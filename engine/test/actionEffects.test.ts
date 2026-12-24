import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/setup.js';
import { applyAction } from '../src/reducer.js';
import { loadBonusCards, loadGrubCards } from '../src/data.js';
import { Action, GameState, LoggedAction } from '../src/types.js';
import { baseConfig, constantRng } from './testHelpers.js';

const bonus = (shorthand: string) => loadBonusCards().findIndex((c) => c.shorthand === shorthand);
const grub = (name: string) => loadGrubCards().findIndex((c) => c.name === name);

function setup(patch: Partial<GameState['players'][number]>, config = {}): GameState {
  const state = createGame(baseConfig(config));
  return { ...state, players: state.players.map((p) => (p.id === 'p1' ? { ...p, ...patch } : p)) };
}

function effectsOf(state: GameState, action: Action) {
  return (applyAction(state, action).actionLog.at(-1) as LoggedAction).effects;
}

test('a damaging Bonus Card logs its name, the damage and what it cost', () => {
  const state = setup({ health: 3, bonusCardHand: [bonus('+1 to attack strength'), bonus('-2 health -> -2 enemy health')] });
  assert.deepEqual(effectsOf(state, { type: 'playBonusCard', playerId: 'p1', cardHandIndex: 1, targetType: 'predator', targetId: 'Eggsmeralda' }), {
    cardName: '-2 health -> -2 enemy health',
    target: { name: 'Eggsmeralda', damage: 2, defeated: false },
    changes: [{ playerId: 'p1', health: -2 }],
  });
});

test('a card with a choice logs what was actually gained', () => {
  const state = setup({ food: 0, bonusCardHand: [bonus('+1 food OR health')] });
  assert.deepEqual(effectsOf(state, { type: 'playBonusCard', playerId: 'p1', cardHandIndex: 0, option: 1 }), {
    cardName: '+1 food OR health',
    changes: [{ playerId: 'p1', food: 1 }],
  });
});

test('claiming a Grub with a card names the Grub that was there, not its replacement', () => {
  const state = setup({ bonusCardHand: [bonus('-1 to enemy health')] });
  const scorpion = grub('Scorpion');
  const inside = { ...state.grubDecks.inside, faceUp: { cardId: scorpion, currentHealth: 1 } };
  const withGrub = { ...state, grubDecks: { ...state.grubDecks, inside } } as GameState;
  const effects = effectsOf(withGrub, { type: 'playBonusCard', playerId: 'p1', cardHandIndex: 0, targetType: 'grub', targetId: 'inside' });
  assert.deepEqual(effects?.target, { name: 'Scorpion', damage: 1, defeated: true });
});

test('a Grub Reward logs the Grub, and Lucky Cricket the card it copied', () => {
  const held = (name: string) => ({ cardId: grub(name), currentHealth: 1, rewardUsed: false });
  assert.deepEqual(effectsOf(setup({ food: 0, grubHand: [held('Wild Grain')] }), { type: 'useGrubReward', playerId: 'p1', grubHandIndex: 0 }), {
    cardName: 'Wild Grain',
    changes: [{ playerId: 'p1', food: 2 }],
  });

  const state = setup({ grubHand: [held('Lucky Cricket')] });
  const withTeammateCard = { ...state, players: state.players.map((p) => (p.id === 'p2' ? { ...p, bonusCardHand: [bonus('2 extra actions')] } : p)) };
  const effects = effectsOf(withTeammateCard, { type: 'useGrubReward', playerId: 'p1', grubHandIndex: 0, targetPlayerId: 'p2', discardExtraCardIndex: 0 });
  assert.deepEqual(effects, { cardName: 'Lucky Cricket', copiedCardName: '2 extra actions' });
});

test('a predator that is defeated and gets back up is logged as both', () => {
  const state = setup(
    { food: 3, lootDrops: ['Cleopoultra'], lootCharges: { Cleopoultra: 3 } },
    { rng: constantRng(0.99), predators: { regular: ['Gravekeeper Fowl', 'Eggsmeralda', 'Sal Moe Nella'], boss: 'Ursula Bone' } },
  );
  const weakened = { ...state, predators: state.predators.map((p) => (p.name === 'Gravekeeper Fowl' ? { ...p, health: 1 } : p)) };
  const effects = effectsOf(weakened, { type: 'useArrowPack', playerId: 'p1', targetType: 'predator', targetId: 'Gravekeeper Fowl' });
  assert.deepEqual(effects?.target, { name: 'Gravekeeper Fowl', damage: 1, defeated: true, revivedWithHealth: 1 });
});
