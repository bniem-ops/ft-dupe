// Fox's Staff's choice between two rolls, and Battle Cry on every Predator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/setup.js';
import { applyAction } from '../src/reducer.js';
import { endTurn } from '../src/turn.js';
import { resolveCombat } from '../src/combat.js';
import { Action, CombatOutcomeLogEntry, CombatRollLogEntry, GameState, PlayerState } from '../src/types.js';
import { baseConfig } from './testHelpers.js';

function facing(predator: string, dice: number[], patch: Partial<PlayerState> = {}, eggspansion = false): GameState {
  const others = ['Chicksune', 'Owl Coopone', 'Sal Moe Nella', 'Hens Gruber'].filter((n) => n !== predator);
  const state = createGame(
    baseConfig({ players: [{ id: 'p1', chickenName: 'Beowing' }], eggspansion, predators: { regular: [predator, others[0], others[1]], boss: others[2] } }),
  );
  let next = 0;
  const rng = () => (next < dice.length ? (dice[next++] - 0.5) / 6 : 0.5);
  const location = state.predators.find((p) => p.name === predator)!.location;
  return {
    ...state,
    actionsRemainingThisTurn: 2,
    weather: { ...state.weather, active: null },
    config: { ...state.config, rng },
    players: state.players.map((p) => ({ ...p, stage: 2, attackStrength: 2, health: 4, maxHealth: 4, food: 5, location, lootDrops: ['Chicksune'], ...patch })),
    predators: state.predators.map((p) => (p.name === predator ? { ...p, stage: 3, health: 4, maxHealth: 4, revealed: true } : p)),
  };
}
const attack = (targetId: string): Action => ({ type: 'attack', playerId: 'p1', targetType: 'predator', targetId, attackStrength: 2 });
const roll = (s: GameState) => s.actionLog.find((e) => e.type === 'combatRoll') as CombatRollLogEntry;
const outcome = (s: GameState) => s.actionLog.find((e) => e.type === 'combatOutcome') as CombatOutcomeLogEntry;

test("Fox's Staff: different results wait for a pick, with nothing paid or applied", () => {
  const before = facing('Sal Moe Nella', [6, 3]);
  const asked = applyAction(before, attack('Sal Moe Nella'));
  assert.deepEqual(asked.pendingRollPick!.options.map((o) => [o.die.rolled, o.die.roll]), [[6, 5], [3, 2]]);
  assert.deepEqual({ ...asked, pendingRollPick: undefined }, { ...before, pendingRollPick: undefined });

  assert.throws(() => applyAction(asked, { type: 'drawCard', playerId: 'p1' }), /picking a roll/);
  assert.throws(() => endTurn(asked), /picking a roll/);
  assert.throws(() => applyAction(asked, { type: 'pickPredatorRoll', playerId: 'p2', index: 0 }));

  // Saved and loaded again in between, as it is in a real game.
  const loaded = { ...JSON.parse(JSON.stringify(asked)), config: { ...asked.config, rng: () => 0.01 } } as GameState;
  const high = applyAction(loaded, { type: 'pickPredatorRoll', playerId: 'p1', index: 0 });
  const low = applyAction(loaded, { type: 'pickPredatorRoll', playerId: 'p1', index: 1 });
  assert.deepEqual(high.players[0].statusEffectsUntilNextEggExchange, ['cannotHeal']);
  assert.deepEqual(low.players[0].statusEffectsUntilNextEggExchange, ['cannotEat']);
  assert.equal(high.players[0].food, 3);
  assert.equal(high.actionsRemainingThisTurn, 1);
  assert.equal(high.pendingRollPick, null);
  assert.deepEqual([roll(high).roll, roll(high).kept, roll(high).picked], [5, 0, true]);
  assert.equal(high.actionLog.at(-1)!.type, 'attack');
  assert.equal('staffPick' in high.config, false);
  assert.throws(() => applyAction(high, { type: 'pickPredatorRoll', playerId: 'p1', index: 0 }));
});

test("Fox's Staff: two rolls with the same result don't stop the attack", () => {
  const after = applyAction(facing('Sal Moe Nella', [4, 2]), attack('Sal Moe Nella')); // 3 and 1: both "may not Eat"
  assert.equal(after.pendingRollPick ?? null, null);
  assert.deepEqual(roll(after).dice!.map((d) => d.roll), [3, 1]);
  assert.equal(roll(after).picked, undefined);
  assert.deepEqual(after.players[0].statusEffectsUntilNextEggExchange, ['cannotEat']);
});

test("Fox's Staff with the Monocle: the higher roll against Cleopoultra hits and takes 1 back instead of 4", () => {
  const asked = applyAction(facing('Cleopoultra', [3, 6], { lootDrops: ['Chicksune', 'Owl Coopone'] }), attack('Cleopoultra'));
  assert.deepEqual(asked.pendingRollPick!.options.map((o) => [o.damageDealt, o.damageTaken]), [[2, 4], [2, 1]]);
  const after = applyAction(asked, { type: 'pickPredatorRoll', playerId: 'p1', index: 1 });
  assert.equal(after.players[0].health, 3);
  assert.equal(outcome(after).damageDealt, 2);
});

test('other dice in the attack stay as they fell, whichever roll is picked', () => {
  // Berserker (stage 3) rolls after the damage: the third die.
  const asked = applyAction(facing('Sal Moe Nella', [6, 2, 6], { stage: 3, health: 4, maxHealth: 5 }), attack('Sal Moe Nella'));
  for (const index of [0, 1] as const) {
    const after = applyAction(asked, { type: 'pickPredatorRoll', playerId: 'p1', index });
    assert.equal(after.players[0].health, 3); // 4 - 3, then a 6 heals 2
  }
});

test('a card that sets the roll acts on one of the two dice', () => {
  const state = facing('Sal Moe Nella', [1, 2], { pendingRollIntercept: { mode: 'forceValue', value: 6 } });
  assert.deepEqual(applyAction(state, attack('Sal Moe Nella')).pendingRollPick!.options.map((o) => o.die.roll), [6, 1]);
});

for (const name of ['Eggsmeralda', 'Shere Corn', 'Weasma and Clawnk', 'Coopella', 'Sheriff of Rottingham', 'Sal Moe Nella', 'Cleopoultra']) {
  test(`Battle Cry and Fox's Staff act on ${name}'s roll`, () => {
    const at = (patch: Partial<PlayerState>) => {
      const s = facing(name, [5, 3], patch, true);
      // Sheriff of Rottingham doesn't roll at stage 3.
      const predators = s.predators.map((p) => (p.name === 'Sheriff of Rottingham' ? { ...p, stage: 2 as const } : p));
      return roll(resolveCombat({ ...s, predators }, 'p1', 'predator', name, 1));
    };
    assert.equal(at({ stage: 1, lootDrops: [] }).roll, 5);
    assert.deepEqual(at({ lootDrops: [] }).dice, [{ rolled: 5, changes: [{ label: 'Battle Cry', amount: -1 }], roll: 4 }]);
    assert.deepEqual([at({}).roll, at({}).kept], [2, 1]);
  });
}
