// What a held card can do, in words for its buttons: "Take 2 food", "Heal 1
// heart". Pure: no DOM. The phone's card screen (mobileCards.js) turns each
// one into a button, where the computer version says "Option 1 / Option 2".
import { PREDATOR_LOOT } from './engine.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const GAINS = {
  food: (n) => `take ${n} food`,
  egg: (n) => `take ${plural(n, 'egg')}`,
  health: (n) => `heal ${plural(n, 'heart')}`,
  meal: (n) => `add ${plural(n, 'meal')}`,
};
const COSTS = {
  food: (n) => `give up ${n} food`,
  egg: (n) => `give up ${plural(n, 'egg')}`,
  health: (n) => `lose ${plural(n, 'heart')}`,
  meal: (n) => `lose ${plural(n, 'meal')}`,
};
const GIFTS = {
  food: (n) => `give ${n} food`,
  egg: (n) => `give ${plural(n, 'egg')}`,
  health: (n) => `heal ${plural(n, 'heart')}`,
  meal: (n) => `add ${plural(n, 'meal')}`,
};

const sentence = (parts) => {
  const text = parts.join(', ');
  return text[0].toUpperCase() + text.slice(1);
};

function describe(delta) {
  const entries = Object.entries(delta);
  const costs = entries.filter(([, n]) => n < 0).map(([what, n]) => COSTS[what](-n));
  const gains = entries.filter(([, n]) => n > 0).map(([what, n]) => GAINS[what](n));
  return sentence([...costs, ...gains]);
}

// The ways to use a Bonus Card or Grub Reward: [{ label, option }]. `option`
// is what the engine calls the choice, and undefined when there is none.
export function cardUses(effect) {
  if (!effect) return [];
  const choices = (labels) => labels.map((label, i) => ({ label, option: i + 1 }));
  if (effect.choiceGain) return choices(effect.choiceGain.map(describe));
  if (effect.teammateChoiceGain) return choices(effect.teammateChoiceGain.map((g) => sentence([GIFTS[g.resource](g.amount)])));
  if (effect.eggOrWeatherImmune) return choices(['Take 1 egg', 'Ignore bad weather for a turn']);
  if (effect.redrawWeatherOrCallEggExchange) return choices(['Draw new weather', 'Swap eggs for food now']);
  if (effect.discardExtraForBonus) {
    const { baseEggGain, eggsGained } = effect.discardExtraForBonus;
    return choices([`Take ${plural(baseEggGain, 'egg')}`, `Discard another card for ${plural(eggsGained, 'egg')}`]);
  }
  const onlyDelta = effect.selfDelta && Object.keys(effect).length === 1;
  return [{ label: onlyDelta ? describe(effect.selfDelta) : 'Use it', option: undefined }];
}

// What a Loot Drop lets its holder do, or null when it works by itself.
//   who: 'anyone' | 'nearby'   someone other than yourself can be chosen
//   place, amount, target      what else has to be picked
//   action(choice)             the engine action, given those picks
// `passive` marks the one that works by itself but can run out.
export function lootUse(name, charges = 0) {
  const loot = PREDATOR_LOOT[name];
  if (!loot) return null;
  if (loot.stash) {
    const what = loot.stash.resource === 'egg' ? 'eggs' : 'food';
    return {
      label: `Take ${what}`,
      left: `${charges} ${what} left`,
      spent: charges < 1,
      who: 'nearby',
      amount: charges,
      action: ({ who, amount }) => ({ type: 'collectFromStash', predatorName: name, amount, targetPlayerId: who }),
    };
  }
  if (loot.chargedRangedAttack) {
    return { label: 'Fire an arrow', left: `${plural(charges, 'arrow')} left. Costs 1 action and 1 food.`, spent: charges < 1, target: 'enemy', actionType: 'useArrowPack' };
  }
  if (loot.activatableAttackReduction) {
    return { label: 'Put it on', left: 'One use', spent: charges < 1, target: 'predatorHere', actionType: 'useGasMask' };
  }
  if (loot.dungeonKeys) {
    return { label: 'Use the keys', left: 'One use', spent: charges < 1, who: 'nearby', whoAlways: true, action: ({ who }) => ({ type: 'useDungeonKeys', targetPlayerId: who }) };
  }
  const limit = { left: `${plural(charges, 'use')} left`, spent: charges < 1 };
  if (loot.everyoneAtLocationRefreshExtraAction) return { label: 'Refresh everyone here', ...limit, action: () => ({ type: 'useChamberstick' }) };
  if (loot.freeDrawBonusCardForSelfOrTeammate) {
    return { label: 'Draw a bonus card', ...limit, who: 'nearby', action: ({ who }) => ({ type: 'useCaveHoard', targetPlayerId: who }) };
  }
  if (loot.healEveryoneAtLocation) {
    return { label: `Heal everyone here ${plural(loot.healEveryoneAtLocation, 'heart')}`, ...limit, action: () => ({ type: 'useHealingPoultice' }) };
  }
  if (loot.freeMoveForSelfOrNearby) {
    return { label: 'Move for free', ...limit, who: 'nearby', place: true, action: ({ who, place }) => ({ type: 'useSecretTunnels', destination: place, targetPlayerId: who }) };
  }
  if (loot.grantsWeatherImmunityForTurn) {
    return { label: 'Ignore the weather for a turn', ...limit, who: 'nearby', whoAlways: true, action: ({ who }) => ({ type: 'usePortableHouse', targetPlayerId: who }) };
  }
  if (loot.returnAttackReduction) return { passive: true, ...limit };
  if (loot.selfRevive) return { passive: true, spent: charges < 1 };
  return null;
}
