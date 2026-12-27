// What a player can do right now, and why not, in words. Mirrors the checks
// in engine/src/actions.ts, which have the last word: anything missed here
// still comes back from there (plainProblem.js puts that into words).
import {
  activeWeatherEffect,
  activeWeatherName,
  attackCostFor,
  getOwnAndBorrowedAbilities,
  maxAttackStrengthFor,
} from './engine.js';
import { isSheltered } from './dayEnd.js';

// A chick manages one at a time. Fully grown birds have nothing left to eat
// towards.
export const healCap = (stage) => (stage === 1 ? 1 : stage === 2 ? 2 : 3);
export const eatCap = (stage) => (stage === 1 ? 1 : stage === 2 ? 2 : 0);

// The most this player could eat or heal in one action, with what they have.
export const mostToEat = (player) => Math.min(eatCap(player.stage), player.food);
export const mostToHeal = (player) => Math.min(healCap(player.stage), player.food, player.maxHealth - player.health);

export const sideOf = (player) => (player.location === 'Coop' ? 'inside' : 'outside');
const isInside = (player) => player.location === 'Coop';

const actsAsInside = (player) =>
  isInside(player) || player.pendingMayActAsInsideThisTurn || getOwnAndBorrowedAbilities(player).some((a) => a.mayPerformInsideActionsOutside);

export const reachesAllGrubs = (player) => getOwnAndBorrowedAbilities(player).some((a) => a.mayAttackGrubsFromAnyLocation);

// The weather keeping this player from fighting Grubs (Pollen), or null.
export function grubTruce(state, player) {
  const blocked = activeWeatherEffect(state, player.id)?.blocksGrubAttacks && !isSheltered(state, player, player.id);
  return blocked ? activeWeatherName(state, player.id) : null;
}

// The weather keeping this player from going there, or null.
export function shutBy(state, player, place) {
  const weather = activeWeatherEffect(state, player.id);
  const shut = weather?.blocksMoveToLocation === place || (weather?.forcesCoopLockdown && place !== 'Coop');
  return shut && !isSheltered(state, player, player.id) ? activeWeatherName(state, player.id) : null;
}

// Whether the place this player is standing in allows an action at all.
export function worksHere(state, player, key) {
  if (key === 'forage') return !isInside(player);
  if (key === 'eat') return !isInside(player) || !!activeWeatherEffect(state, player.id)?.allowsEatInside;
  if (['layEgg', 'heal', 'brood'].includes(key)) return actsAsInside(player);
  return true;
}

const no = (short, full) => ({ short, full });
const WRONG_PLACE = {
  forage: 'You can only forage outside the Coop.',
  eat: 'You can only eat outside the Coop.',
  layEgg: 'You can only lay an egg in the Coop.',
  heal: 'You can only heal in the Coop.',
  brood: 'You can only brood in the Coop.',
};

function noTargetHere(state, player) {
  const predator = state.predators.find((p) => p.location === player.location && p.revealed && !p.defeated);
  const grubs = (reachesAllGrubs(player) ? ['inside', 'outside'] : [sideOf(player)]).map((side) => state.grubDecks[side].faceUp).filter(Boolean);
  const truce = grubTruce(state, player);
  const healths = [...(predator && !predator.cannotBeAttackedToday ? [predator.health] : []), ...(truce ? [] : grubs.map((g) => g.currentHealth))];
  if (healths.length === 0) {
    if (predator) return no('not today', `${predator.name} can’t be attacked on the day someone moves in.`);
    if (grubs.length > 0) return no('no grubs', `No fighting Grubs while ${truce} lasts, and there’s no Predator where you are.`);
    return no('nothing here', 'There’s nothing to attack where you are.');
  }
  if (healths.some((h) => h <= 0)) return null; // there for the taking
  if (maxAttackStrengthFor(state, player.id).maxAttackStrength < 1) return no('too weak', 'Your attack strength is 0 right now.');
  if (attackCostFor(state, player.id, 1) > player.food) return no('needs food', 'Attacking costs food, and you have none.');
  return null;
}

// Why this action can't be used, or null if it can: `short` for a button's
// small print, `full` for a sentence. Doesn't look at whose turn it is or
// how many actions are left.
export function cannotBecause(state, player, key) {
  const stuck = player.statusEffectsUntilNextEggExchange;
  if (!worksHere(state, player, key)) return no('not here', WRONG_PLACE[key]);
  if (key === 'forage') {
    const cost = (!isSheltered(state, player, player.id) && activeWeatherEffect(state, player.id)?.onForageCost) || 1;
    if (state.actionsRemainingThisTurn < cost) return no(`needs ${cost} actions`, `Foraging takes ${cost} actions while ${activeWeatherName(state, player.id)} lasts.`);
  }
  if (key === 'layEgg' && player.stage === 1) return no('not for chicks', 'Chicks can’t lay eggs yet. Eat to grow.');
  if (key === 'eat') {
    if (eatCap(player.stage) < 1) return no('fully grown', 'You’re fully grown, so there’s nothing left to eat for.');
    if (stuck.includes('cannotEat')) return no('not allowed yet', 'You can’t eat until the next Egg Exchange.');
    if (player.food < 1) return no('needs food', 'You have no food to eat.');
  }
  if (key === 'heal') {
    if (player.health >= player.maxHealth) return no('full health', 'You already have all your hearts.');
    if (stuck.includes('cannotHeal')) return no('not allowed yet', 'You can’t heal until the next Egg Exchange.');
    if (player.food < 1) return no('needs food', 'Healing costs 1 food per heart, and you have none.');
  }
  if (key === 'brood') {
    if (!state.players.some((p) => !p.alive)) return no('no one to help', 'Everyone is still in the game, so there’s no one to bring back.');
    if (player.eggs < 1) return no('needs an egg', 'Bringing someone back costs an egg, and you have none.');
  }
  if (key === 'move' && stuck.includes('cannotLeaveLocation')) return no('stuck here', `You can’t leave ${player.location} until the next Egg Exchange.`);
  if (key === 'attack') return noTargetHere(state, player);
  return null;
}
