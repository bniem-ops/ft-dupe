// What there is to know about something you can attack, for both the phone's
// and the computer's attack screens.
import { attackCostFor, findPredator, getActiveChickenAbilities, loadGrubCards, lootUsesLeft, maxAttackStrengthFor, parseIntField, PREDATOR_LOOT } from './engine.js';
import { predatorImagePath } from './predatorArt.js';
import { grubImagePath } from './grubArt.js';
import { cleanEffectText } from './combatSteps.js';
import { splitLoot } from './moments.js';

export const faceUpGrub = (deckSide) => (deckSide.faceUp ? loadGrubCards()[deckSide.faceUp.cardId] : null);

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
export function biteOn(player, target) {
  if ((player.pendingDodgeNextAttack || player.pendingReflectReturnAttack) && target.name !== 'Owl Coopone') return 0;
  const passive = getActiveChickenAbilities(player.chickenName, player.stage).reduce((sum, a) => sum + (a.returnAttackReduction ?? 0), 0);
  const loot = [...new Set(player.lootDrops)].reduce((sum, name) => sum + (lootUsesLeft(player, name) > 0 ? (PREDATOR_LOOT[name]?.returnAttackReduction ?? 0) : 0), 0);
  return Math.max(0, target.bite - passive - loot - player.pendingIncomingDamageReduction);
}

// How hard to hit until told otherwise: enough to beat it if that can be
// paid for, or as much as can.
export function startingStrength(state, playerId, target) {
  if (target.health <= 0) return 0;
  const { food } = state.players.find((p) => p.id === playerId);
  const most = Math.min(maxAttackStrengthFor(state, playerId).maxAttackStrength, target.health);
  for (let n = most; n > 1; n--) if (attackCostFor(state, playerId, n) <= food) return n;
  return 1;
}
