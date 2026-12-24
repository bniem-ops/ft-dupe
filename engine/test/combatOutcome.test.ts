// Every attack should leave one CombatOutcomeLogEntry describing what it
// actually did — the UI's combat scene plays from this record alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/setup.js';
import { applyAction } from '../src/reducer.js';
import { resolveCombat } from '../src/combat.js';
import { loadGrubCards } from '../src/data.js';
import { CombatOutcomeLogEntry, GameState, PlayerState, PredatorState } from '../src/types.js';
import { baseConfig, constantRng } from './testHelpers.js';

const ROLL_1 = constantRng(0);
const ROLL_4 = constantRng(0.5);
const ROLL_6 = constantRng(0.999);

function setup(predatorName: string, rng: () => number, playerPatch: Partial<PlayerState> = {}, predatorPatch: Partial<PredatorState> = {}): GameState {
  const base = createGame(
    baseConfig({ predators: { regular: [predatorName, 'Sal Moe Nella', 'Professor Moltiarty'], boss: 'Ursula Bone' } }),
  );
  const location = base.predators.find((p) => p.name === predatorName)!.location;
  return {
    ...base,
    config: { ...base.config, rng },
    weather: { ...base.weather, active: null },
    players: base.players.map((p) =>
      p.id === 'p1' ? { ...p, food: 9, health: 6, maxHealth: 6, attackStrength: 3, location, ...playerPatch } : p,
    ),
    predators: base.predators.map((p) => (p.name === predatorName ? { ...p, ...predatorPatch } : p)),
  };
}

function attack(state: GameState, targetId: string, attackStrength: number): { next: GameState; outcome: CombatOutcomeLogEntry } {
  const next = applyAction(state, { type: 'attack', playerId: 'p1', targetType: 'predator', targetId, attackStrength });
  const outcomes = next.actionLog.filter((e): e is CombatOutcomeLogEntry => e.type === 'combatOutcome');
  assert.equal(outcomes.length, 1);
  return { next, outcome: outcomes[0] };
}

test('records a plain hit and its return attack, and sits between the rolls and the action', () => {
  const { next, outcome } = attack(setup('Cleopoultra', ROLL_1, {}, { health: 6, maxHealth: 6 }), 'Cleopoultra', 2);
  assert.equal(outcome.damageDealt, 2);
  assert.equal(outcome.targetHealthBefore, 6);
  assert.equal(outcome.targetHealthAfter, 4);
  assert.equal(outcome.damageTaken, 2);
  assert.equal(outcome.attackerHealthBefore, 6);
  assert.equal(outcome.attackerHealthAfter, next.players.find((p) => p.id === 'p1')!.health);
  assert.equal(outcome.missed, false);
  assert.equal(outcome.defeated, false);
  assert.deepEqual(next.actionLog.map((e) => e.type), ['combatRoll', 'combatOutcome', 'attack']);
});

test('records a miss when the Predator dodges', () => {
  const { outcome } = attack(setup('Cleopoultra', ROLL_6), 'Cleopoultra', 2);
  assert.equal(outcome.missed, true);
  assert.equal(outcome.damageDealt, 0);
  assert.equal(outcome.targetHealthAfter, outcome.targetHealthBefore);
});

test('separates damage from a self-heal in the same attack', () => {
  const { outcome } = attack(setup('Eggsmeralda', ROLL_4, {}, { health: 8, maxHealth: 8 }), 'Eggsmeralda', 3);
  assert.equal(outcome.damageDealt, 3);
  assert.equal(outcome.targetHealed, 1);
  assert.equal(outcome.targetHealthAfter, 6);
});

test('records a defeat, and a fallen attacker', () => {
  const win = attack(setup('Cleopoultra', ROLL_1, {}, { health: 1 }), 'Cleopoultra', 1).outcome;
  assert.equal(win.defeated, true);
  assert.equal(win.revivedWithHealth, null);
  const loss = attack(setup('Cleopoultra', ROLL_1, { health: 1 }), 'Cleopoultra', 1).outcome;
  assert.equal(loss.attackerFell, true);
  assert.equal(loss.attackerHealthAfter, 0);
});

test('records Gravekeeper Fowl reviving', () => {
  const { outcome } = attack(setup('Gravekeeper Fowl', ROLL_6, {}, { health: 1, cannotBeAttackedToday: false }), 'Gravekeeper Fowl', 1);
  assert.equal(outcome.defeated, true);
  assert.equal(outcome.targetHealthAfter, 0);
  assert.ok((outcome.revivedWithHealth ?? 0) > 0);
});

test('lists splash damage to others, not to the attacker', () => {
  const base = setup('Shere Corn', ROLL_6);
  const location = base.players.find((p) => p.id === 'p1')!.location;
  const together = { ...base, players: base.players.map((p) => ({ ...p, location })) };
  const { outcome } = attack(together, 'Shere Corn', 1);
  assert.deepEqual(outcome.othersHurt.map((h) => [h.playerId, h.damage]), [['p2', 1]]);
});

test('credits a held Grub shield, so damage taken matches the health actually lost', () => {
  const cardId = loadGrubCards().findIndex((c) => c.name === 'Scorpion');
  const state = setup('Cleopoultra', ROLL_1, { stage: 3, grubHand: [{ cardId, currentHealth: 1, rewardUsed: false }] });
  const next = applyAction(state, {
    type: 'attack', playerId: 'p1', targetType: 'predator', targetId: 'Cleopoultra', attackStrength: 1, grubShieldIndex: 0,
  });
  const outcome = next.actionLog.find((e): e is CombatOutcomeLogEntry => e.type === 'combatOutcome')!;
  assert.equal(outcome.damageShielded, 1);
  assert.equal(outcome.attackerHealthAfter, next.players.find((p) => p.id === 'p1')!.health);
  assert.equal(outcome.attackerHealthBefore - outcome.attackerHealthAfter, outcome.damageTaken);
});

test('names the Grub that was fought, not the one dealt to replace it', () => {
  const base = setup('Cleopoultra', ROLL_4);
  const cardId = loadGrubCards().findIndex((c) => c.name === 'Scorpion');
  const state = {
    ...base,
    grubDecks: { ...base.grubDecks, outside: { ...base.grubDecks.outside, faceUp: { cardId, currentHealth: 1, rewardUsed: false } } },
  };
  const next = resolveCombat(state, 'p1', 'grub', 'outside', 3);
  const outcome = next.actionLog.find((e): e is CombatOutcomeLogEntry => e.type === 'combatOutcome')!;
  assert.equal(outcome.targetName, 'Scorpion');
  assert.equal(outcome.targetStage, null);
  assert.equal(outcome.targetType, 'grub');
});
