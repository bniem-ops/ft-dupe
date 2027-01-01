// Works out what a played card (or other direct-effect action) actually did,
// by comparing the state before and after it, so the log can name the card
// and its result. The raw Action only holds a hand index, which means
// nothing once the card has left the hand. Attacks don't come through here:
// combat.ts records those in more detail as CombatOutcomeLogEntry.
import { Action, ActionEffects, ActionTargetEffect, GameState, PlayerChange } from './types.js';
import { loadBonusCards, loadGrubCards } from './data.js';
import { predatorHealthLost } from './weatherHealth.js';

const RECORDED = new Set<Action['type']>(['playBonusCard', 'useGrubReward', 'useArrowPack', 'attackDiscardedGrub', 'discardBonusCard']);

function bonusCardName(cardId: number | undefined): string | undefined {
  return cardId == null ? undefined : loadBonusCards()[cardId]?.shorthand ?? undefined;
}

function playerChanges(before: GameState, after: GameState): PlayerChange[] {
  const changes: PlayerChange[] = [];
  for (const now of after.players) {
    const was = before.players.find((p) => p.id === now.id);
    if (!was) continue;
    const change: PlayerChange = { playerId: now.id };
    if (now.food !== was.food) change.food = now.food - was.food;
    if (now.eggs !== was.eggs) change.eggs = now.eggs - was.eggs;
    if (now.stage !== was.stage) {
      // Levelling up resets the meal counter and raises health, so those
      // differences aren't what the card itself gave.
      change.grewToStage = now.stage;
    } else {
      if (now.health !== was.health) change.health = now.health - was.health;
      if (now.mealCounter !== was.mealCounter) change.meals = now.mealCounter - was.mealCounter;
    }
    if (was.alive && !now.alive) change.fell = true;
    if (Object.keys(change).length > 1) changes.push(change);
  }
  return changes;
}

function targetEffect(before: GameState, after: GameState, playerId: string, targetType: 'predator' | 'grub', targetId: string): ActionTargetEffect | undefined {
  if (targetType === 'predator') {
    const was = before.predators.find((p) => p.name === targetId);
    const now = after.predators.find((p) => p.name === targetId);
    if (!was || !now) return undefined;
    // Gravekeeper Fowl can be defeated and get straight back up.
    const revived = !now.defeated && after.actionLog.slice(before.actionLog.length).some((e) => e.type === 'combatRoll' && e.kind === 'revive' && e.triggered);
    if (revived) return { name: was.name, damage: was.health, defeated: true, revivedWithHealth: now.health };
    return { name: was.name, damage: predatorHealthLost(was, now), defeated: now.defeated && !was.defeated };
  }
  const side = targetId === 'inside' ? 'inside' : 'outside';
  const was = before.grubDecks[side].faceUp;
  if (!was) return undefined;
  const name = loadGrubCards()[was.cardId]?.name ?? 'Grub';
  const now = after.grubDecks[side].faceUp;
  if (now?.cardId === was.cardId) return { name, damage: was.currentHealth - now.currentHealth, defeated: false };
  const claimed = !!after.players.find((p) => p.id === playerId)?.grubHand.some((h) => h.cardId === was.cardId);
  return { name, damage: claimed ? was.currentHealth : 0, defeated: claimed };
}

export function describeEffects(before: GameState, after: GameState, action: Action): ActionEffects | undefined {
  if (!RECORDED.has(action.type)) return undefined;
  const player = before.players.find((p) => p.id === action.playerId);
  if (!player) return undefined;
  const effects: ActionEffects = {};

  let cardName: string | undefined;
  if (action.type === 'playBonusCard' || action.type === 'discardBonusCard') {
    cardName = bonusCardName(player.bonusCardHand[action.cardHandIndex]);
  } else if (action.type === 'useGrubReward') {
    cardName = loadGrubCards()[player.grubHand[action.grubHandIndex]?.cardId]?.name ?? undefined;
    if (cardName === 'Lucky Cricket' && action.discardExtraCardIndex != null) {
      const teammate = before.players.find((p) => p.id === action.targetPlayerId);
      const copied = bonusCardName(teammate?.bonusCardHand[action.discardExtraCardIndex]);
      if (copied) effects.copiedCardName = copied;
    }
  } else if (action.type === 'attackDiscardedGrub') {
    const cardId = before.grubDecks[action.side].discard[action.discardIndex];
    cardName = loadGrubCards()[cardId]?.name ?? undefined;
    const claimed = (after.players.find((p) => p.id === action.playerId)?.grubHand.length ?? 0) > player.grubHand.length;
    effects.target = { name: cardName ?? 'Grub', damage: action.attackStrength, defeated: claimed };
  }
  if (cardName) effects.cardName = cardName;
  if (action.type === 'discardBonusCard') return effects;

  if ('targetType' in action && action.targetType && action.targetId) {
    const target = targetEffect(before, after, action.playerId, action.targetType, action.targetId);
    if (target) effects.target = target;
  }
  const changes = playerChanges(before, after);
  if (changes.length > 0) effects.changes = changes;
  return effects;
}
