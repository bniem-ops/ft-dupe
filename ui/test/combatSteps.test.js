import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitCombat, buildCombatSteps, outcomeSentence } from '../src/combatSteps.js';

const nameOf = (id) => ({ p1: 'Ann', p2: 'Bo' })[id] ?? id;
const outcome = (patch = {}) => ({
  type: 'combatOutcome', playerId: 'p1', targetType: 'predator', targetName: 'Cleopoultra', targetStage: 1, strength: 1,
  missed: false, dodged: false, damageDealt: 1, targetHealed: 0, targetHealthBefore: 4, targetHealthAfter: 3, targetMaxHealth: 4,
  damageTaken: 2, damageShielded: 0, attackerHealthBefore: 4, attackerHealthAfter: 2, attackerMaxHealth: 4,
  othersHurt: [], attackerFell: false, defeated: false, revivedWithHealth: null, ...patch,
});
const roll = (kind, patch = {}) => ({ type: 'combatRoll', playerId: 'p1', targetName: 'Cleopoultra', kind, roll: 4, triggered: false, effectText: null, ...patch });
const kinds = (steps) => steps.map((s) => s.kind);

test('plays roll, strike, then return attack, with health moving only at each blow', () => {
  const steps = buildCombatSteps({ outcome: outcome(), rolls: [roll('predatorEffect')] }, nameOf);
  assert.deepEqual(kinds(steps), ['intro', 'roll', 'strike', 'counter']);
  assert.deepEqual(steps[1].after, { attackerHealth: 4, targetHealth: 4 });
  assert.deepEqual(steps[2].after, { attackerHealth: 4, targetHealth: 3 });
  assert.deepEqual(steps[3].after, { attackerHealth: 2, targetHealth: 3 });
});

test('a miss does not hurt the target', () => {
  const steps = buildCombatSteps({ outcome: outcome({ missed: true, damageDealt: 0, targetHealthAfter: 4 }), rolls: [] }, nameOf);
  assert.equal(steps[1].missed, true);
  assert.equal(steps[1].after.targetHealth, 4);
});

test('shows the full hit before the heal', () => {
  const steps = buildCombatSteps({ outcome: outcome({ damageDealt: 3, targetHealed: 1, targetHealthAfter: 2 }), rolls: [] }, nameOf);
  assert.deepEqual(kinds(steps), ['intro', 'strike', 'heal', 'counter']);
  assert.equal(steps[1].after.targetHealth, 1);
  assert.equal(steps[2].after.targetHealth, 2);
});

test('the revive roll waits until after the defeat', () => {
  const o = outcome({ defeated: true, damageDealt: 4, targetHealthAfter: 0, damageTaken: 0, revivedWithHealth: 2 });
  const steps = buildCombatSteps({ outcome: o, rolls: [roll('revive', { triggered: true }), roll('predatorEffect')] }, nameOf);
  assert.deepEqual(kinds(steps), ['intro', 'roll', 'strike', 'defeat', 'roll', 'revive']);
  assert.equal(steps.at(-1).after.targetHealth, 2);
});

test('groups each attack with its own rolls and leaves other entries alone', () => {
  const production = { type: 'productionRoll', roll: 3 };
  const { attacks, rest } = splitCombat([
    production, roll('predatorEffect'), outcome(), roll('fogDodge'), roll('predatorEffect'), outcome({ playerId: 'p2' }), { type: 'attackWithCompanion' },
  ]);
  assert.deepEqual(attacks.map((a) => [a.outcome.playerId, a.rolls.length]), [['p1', 1], ['p2', 2]]);
  assert.deepEqual(rest.map((e) => e.type), ['productionRoll', 'attackWithCompanion']);
});

test('a revive roll with no Attack around it (Arrow Pack) is left for the small die', () => {
  const { attacks, rest } = splitCombat([roll('revive'), { type: 'useArrowPack' }]);
  assert.equal(attacks.length, 0);
  assert.deepEqual(rest.map((e) => e.type), ['combatRoll', 'useArrowPack']);
});

test('the log sentence says what happened', () => {
  assert.equal(outcomeSentence(outcome(), nameOf), 'Ann hit Cleopoultra for 1, took 2 back.');
  assert.equal(outcomeSentence(outcome({ missed: true, damageDealt: 0, damageTaken: 0 }), nameOf), 'Ann attacked Cleopoultra and missed.');
  assert.match(outcomeSentence(outcome({ defeated: true, othersHurt: [{ playerId: 'p2', damage: 1, fell: false }] }), nameOf), /Bo took 1\. Defeated!$/);
});

test('a Fog miss is one beat: no separate dodge afterwards', () => {
  const o = outcome({ missed: true, dodged: true, damageDealt: 0, targetHealthAfter: 4, damageTaken: 0, attackerHealthAfter: 4 });
  const steps = buildCombatSteps({ outcome: o, rolls: [roll('fogDodge', { roll: 1, triggered: true }), roll('predatorEffect')] }, nameOf);
  assert.deepEqual(kinds(steps), ['intro', 'roll', 'roll', 'strike']);
  assert.match(steps[3].text, /fog/);
});

test('Berserker is rolled after the damage lands, and heals only then', () => {
  const o = outcome({ damageTaken: 2, attackerHealthAfter: 3 }); // 4, down to 2, back up to 3
  const steps = buildCombatSteps({ outcome: o, rolls: [roll('damageHeal', { triggered: true, healed: 1 })] }, nameOf);
  assert.deepEqual(kinds(steps), ['intro', 'strike', 'counter', 'roll']);
  assert.deepEqual(steps.slice(2).map((s) => s.after.attackerHealth), [2, 3]);
});

test('a roll says what it is for before the die lands', () => {
  const steps = buildCombatSteps({ outcome: outcome(), rolls: [roll('fogDodge', { triggersOn: '1-2' })] }, nameOf);
  assert.equal(steps[1].title, 'Fog');
  assert.equal(steps[1].waiting, '1–2: the attack misses');
});
