// Log sentences for played cards and for the abilities and loot that aren't
// one of the eight basic actions (those are in app.js's formatLogEntry).
// Plain strings, no DOM, so they can be tested directly. What a card did
// comes from the engine's own record (action.effects); entries from games
// started before that existed only have the action itself.
import { loadGrubCards } from './engine.js';

const signed = (n) => (n > 0 ? `+${n}` : `−${-n}`);

function changeText(c, nameOf) {
  const parts = [];
  if (c.food) parts.push(`${signed(c.food)} food`);
  if (c.eggs) parts.push(`${signed(c.eggs)} ${Math.abs(c.eggs) === 1 ? 'egg' : 'eggs'}`);
  if (c.meals) parts.push(`${signed(c.meals)} ${Math.abs(c.meals) === 1 ? 'meal' : 'meals'}`);
  if (c.health) parts.push(`${signed(c.health)} health`);
  if (c.grewToStage) parts.push(`grew to Stage ${c.grewToStage}`);
  if (c.fell) parts.push('has fallen');
  return `${nameOf(c.playerId)}: ${parts.join(', ')}.`;
}

function resultText({ target, changes = [] }, nameOf) {
  const parts = [];
  if (target?.damage > 0) parts.push(`${target.name} took ${target.damage} damage.`);
  if (target?.defeated) {
    parts.push(target.revivedWithHealth != null ? `Defeated, but revived with ${target.revivedWithHealth} health.` : 'Defeated!');
  }
  return [...parts, ...changes.map((c) => changeText(c, nameOf))].join(' ');
}

export function actionSentence(action, nameOf) {
  const name = nameOf(action.playerId);
  const other = action.targetPlayerId ? nameOf(action.targetPlayerId) : null;
  const effects = action.effects ?? {};
  const withResult = (sentence) => [sentence, resultText(effects, nameOf)].filter(Boolean).join(' ');

  switch (action.type) {
    case 'playBonusCard':
      return withResult(effects.cardName ? `${name} played “${effects.cardName}”.` : `${name} played a Bonus Card.`);
    case 'useGrubReward': {
      if (!effects.cardName) return withResult(`${name} used a Grub Reward.`);
      if (effects.copiedCardName) return withResult(`${name} used ${effects.cardName} to copy “${effects.copiedCardName}”.`);
      const reward = loadGrubCards().find((g) => g.name === effects.cardName)?.reward;
      return withResult(`${name} used ${effects.cardName}${reward ? ` (${reward})` : ''}.`);
    }
    case 'discardBonusCard':
      return effects.cardName ? `${name} discarded “${effects.cardName}”.` : `${name} discarded a Bonus Card.`;
    case 'useArrowPack':
      return withResult(`${name} fired an arrow.`);
    case 'attackDiscardedGrub':
      return withResult(`${name} raided the Grub discard pile.`);
    case 'giftFood':
      return `${name} gave food to ${other}.`;
    case 'sacrificeHealthForEggs':
      return `${name} gave up health for eggs.`;
    case 'payEggForCard':
      return `${name} paid an egg for a Bonus Card.`;
    case 'freeOutsideMove':
    case 'useFreeMoveGrant':
      return `${name} moved to ${action.destination} for free.`;
    case 'freeMoveToCoop':
      return `${name} moved to the Coop for free.`;
    case 'completeForcedRelocation':
      return `${name} was driven off to ${action.destination}.`;
    case 'drawTwoKeepOne':
      return `${name} looked at two Bonus Cards and kept one.`;
    case 'completeRevival':
      return `${name} came back as ${action.chickenName}.`;
    case 'collectFromStash':
      return `${name} took ${action.amount} from ${action.predatorName}’s stash${other && other !== name ? ` for ${other}` : ''}.`;
    case 'useGasMask':
      return `${name} used the Gas Mask against ${action.targetId}.`;
    case 'refreshExtraActionToken':
      return `${name} refreshed their Extra Action Token.`;
    case 'useChamberstick':
      return `${name} used the Chamberstick.`;
    case 'useCaveHoard':
      return `${name} drew from the Cave Hoard${other && other !== name ? ` for ${other}` : ''}.`;
    case 'useHealingPoultice':
      return `${name} used the Healing Poultice.`;
    case 'useSecretTunnels':
      return `${name} used the Secret Tunnels to move ${other && other !== name ? `${other} ` : ''}to ${action.destination}.`;
    case 'tagAlong':
      return `${name} tagged along with ${other}.`;
    case 'useStrategem':
      return `${name} used Strategem on ${other}’s roll.`;
    case 'useDeusEggsMachina':
      return `${name} used Deus Eggs Machina on ${other}’s roll.`;
    case 'useWhereverAnyWeather':
      return `${name} used Wherever, any Weather.`;
    case 'useDungeonKeys':
      return `${name} used the Dungeon Keys on ${other}.`;
    case 'usePortableHouse':
      return `${name} used the Portable House for ${other}.`;
    case 'adHocEggExchange':
      return `${name} exchanged ${action.amount} ${action.amount === 1 ? 'egg' : 'eggs'} for food.`;
    case 'useWildernessGuide':
      return `${name} guided ${other} to ${action.destination}.`;
    case 'collectBoardEgg':
      return `${name} collected an egg from ${action.location}.`;
    case 'useWeatherActionAdjustment':
      return `${name} used the weather’s action change.`;
    default:
      return `${name} — ${action.type}.`;
  }
}
