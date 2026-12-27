// Every roll outside an attack's own effect rolls is logged too, so the table
// can show a labeled die for it (types.ts's AbilityRollLogEntry, and the
// returnReduction/damageHeal kinds of CombatRollLogItem).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/setup.js';
import { applyAction } from '../src/reducer.js';
import { loadGrubCards } from '../src/data.js';
import { Action, GameState } from '../src/types.js';
import { baseConfig } from './testHelpers.js';

// p1 as the given chicken at stage 3, with these dice coming up in turn.
function ready(chickenName: string, dice: number[], patch: Partial<GameState['players'][number]> = {}): GameState {
  const state = createGame(baseConfig({ players: [{ id: 'p1', chickenName }] }));
  let i = 0;
  return {
    ...state,
    turnOrder: ['p1'],
    currentPlayerIndex: 0,
    actionsRemainingThisTurn: 2,
    weather: { ...state.weather, active: null },
    config: { ...state.config, rng: () => (dice[i++ % dice.length] - 0.5) / 6 },
    players: state.players.map((p) => ({ ...p, stage: 3, health: 5, maxHealth: 6, food: 5, eggs: 0, ...patch })),
  };
}
const rollsOf = (s: GameState, action: Action) =>
  applyAction(s, action).actionLog.flatMap((e) => (e.type === 'abilityRoll' ? [[e.name, e.roll, e.triggered, e.effectText]] : []));

test('The Forager, Well-Laid Plans and Wherever any Weather log their roll', () => {
  const outside = { location: 'Badlands' as const };
  assert.deepEqual(rollsOf(ready('Eggatha Christie', [3], outside), { type: 'forage', playerId: 'p1' }), [['The Forager', 3, true, '2 food']]);
  assert.deepEqual(rollsOf(ready('Princess Layer', [2], { location: 'Coop' }), { type: 'layEgg', playerId: 'p1' }), [['Well-Laid Plans', 2, false, '2 eggs']]);
  assert.deepEqual(rollsOf(ready('Chickira', [3]), { type: 'useWhereverAnyWeather', playerId: 'p1' }), [['Wherever, any Weather', 3, false, 'new weather']]);
});

test('an ordinary forage rolls nothing', () => {
  assert.deepEqual(rollsOf(ready('Wyatt Chirp', [3], { location: 'Badlands' }), { type: 'forage', playerId: 'p1' }), []);
});

test('Ladybug logs each of its three dice', () => {
  const cardId = loadGrubCards().findIndex((g) => g.name === 'Ladybug');
  const s = ready('Wyatt Chirp', [4, 1, 2], { grubHand: [{ cardId, currentHealth: 3, rewardUsed: false }] });
  assert.deepEqual(rollsOf(s, { type: 'useGrubReward', playerId: 'p1', grubHandIndex: 0 }), [
    ['Ladybug: eggs', 4, true, '+4 eggs'],
    ['Ladybug: food', 1, true, '+1 food'],
    ['Ladybug: health', 2, true, '-2 health'],
  ]);
});

test('an attack logs Roly Poly and Berserker rolls, with what was healed', () => {
  // The upgrade is given both ways it can be stored, as a mark on the player
  // and as the held card itself, so this only tests the roll.
  const cardId = loadGrubCards().findIndex((g) => g.name === 'Roly Poly');
  const mark: object = { permanentReturnAttackReductionRoll: { threshold: 4, amount: 1 } };
  const s = ready('Beowing', [3], { grubHand: [{ cardId, currentHealth: 2, rewardUsed: true }], ...mark });
  const target = s.predators.find((p) => p.name === 'Eggsmeralda')!;
  const at = { ...s, players: s.players.map((p) => ({ ...p, location: target.location })) };
  const after = applyAction(at, { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: target.name, attackStrength: 1 });
  const rolls = after.actionLog.flatMap((e) => (e.type === 'combatRoll' ? [e] : []));
  assert.deepEqual(rolls.map((r) => [r.kind, r.triggered]), [['predatorEffect', false], ['returnReduction', false], ['damageHeal', true]]);
  assert.equal(rolls[2].healed, 1);
});
