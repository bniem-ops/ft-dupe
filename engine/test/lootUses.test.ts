// "(multi-use)" Loot Drops stop after 3 uses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/setup.js';
import { resolveCombat } from '../src/combat.js';
import { completeRevival, useCaveHoard, useChamberstick, useGasMask, useHealingPoultice, usePortableHouse, useSecretTunnels } from '../src/actions.js';
import { grantLootDrop, lootUsesLeft, PREDATOR_LOOT } from '../src/abilities/predators.js';
import { addMeals } from '../src/leveling.js';
import { loadPredators } from '../src/data.js';
import { GameState } from '../src/types.js';
import { baseConfig, seededRng } from './testHelpers.js';

const p1Of = (state: GameState) => state.players.find((p) => p.id === 'p1')!;

function holding(loot: string, patch: Partial<GameState['players'][number]> = {}): GameState {
  const state = createGame(baseConfig());
  return { ...state, players: state.players.map((p) => (p.id === 'p1' ? { ...p, lootDrops: [loot], ...patch } : p)) };
}

// p1 and a Predator with a return attack of 2 or more that never rolls its effect.
function facing(patch: Partial<GameState['players'][number]> = {}): GameState {
  const state = holding('Hens Gruber', { health: 50, maxHealth: 50, ...patch });
  return {
    ...state,
    config: { ...state.config, rng: () => 0 },
    predators: state.predators.map((p) => (p.name === 'Eggsmeralda' ? { ...p, name: 'Hens Gruber', stage: 1 as const, health: 50, maxHealth: 50 } : p)),
  };
}

test('every card printed "(multi-use)" has a limit of 3', () => {
  const printed = loadPredators().filter((p) => p.name && /multi-use/i.test(p.lootDrop ?? '')).map((p) => p.name as string);
  assert.equal(printed.length, 7);
  for (const name of printed) assert.equal(PREDATOR_LOOT[name].maxUses ?? PREDATOR_LOOT[name].chargedRangedAttack?.charges, 3, name);
});

const uses: [string, (s: GameState) => GameState][] = [
  ['Coopella', (s) => useChamberstick(s, 'p1')],
  ["Hendel's Mother", (s) => useCaveHoard(s, 'p1')],
  ['Chew Bawka', (s) => useHealingPoultice(s, 'p1')],
  ['Weasma and Clawnk', (s) => useSecretTunnels(s, 'p1', 'Badlands')],
  ['Layonardo', (s) => usePortableHouse(s, 'p1', 'p1')],
];
for (const [name, use] of uses) {
  test(`${name}'s Loot works 3 times, then refuses`, () => {
    let state = holding(name);
    for (const left of [2, 1, 0]) {
      state = use(state);
      assert.equal(lootUsesLeft(p1Of(state), name), left);
    }
    assert.throws(() => use(state), /no uses left/);
    assert.deepEqual(p1Of(state).lootDrops, [name]);
  });
}

test("using a card on a teammate spends the holder's use and still reaches the teammate", () => {
  const start = holding('Layonardo');
  const state = { ...start, players: start.players.map((p) => ({ ...p, location: 'Coop' as const })) };
  const after = usePortableHouse(state, 'p1', 'p2');
  assert.equal(lootUsesLeft(p1Of(after), 'Layonardo'), 2);
  assert.equal(after.players.find((p) => p.id === 'p2')!.pendingWeatherImmuneUntilNextTurn, true);
});

test('Bandit Mask softens 3 attacks, then stops', () => {
  let state = facing();
  const damage: number[] = [];
  for (let i = 0; i < 4; i++) {
    const before = p1Of(state).health;
    state = resolveCombat(state, 'p1', 'predator', 'Hens Gruber', 1);
    damage.push(before - p1Of(state).health);
  }
  assert.deepEqual(damage, [1, 1, 1, 2]);
  assert.equal(lootUsesLeft(p1Of(state), 'Hens Gruber'), 0);
});

test('Bandit Mask keeps its use when there was nothing to soften', () => {
  for (const patch of [{ pendingDodgeNextAttack: true }, { pendingIncomingDamageReduction: 5 }]) {
    const after = resolveCombat(facing(patch), 'p1', 'predator', 'Hens Gruber', 1);
    assert.equal(lootUsesLeft(p1Of(after), 'Hens Gruber'), 3);
  }
});

test('winning a multi-use card starts it at 3', () => {
  const after = resolveCombat(facing({ lootDrops: [] }), 'p1', 'predator', 'Hens Gruber', 60);
  assert.equal(p1Of(after).lootCharges['Hens Gruber'], 3);
});

test('Loot dealt at the start on difficulty 1 is ready to use', () => {
  const plain = createGame(baseConfig());
  const full: Record<string, number> = {
    Eggsmeralda: 3, 'Sal Moe Nella': 3, Cleopoultra: 3, 'Professor Moltiarty': 1, 'Sheriff of Rottingham': 1, 'Gravekeeper Fowl': 1,
    'Hens Gruber': 3, Coopella: 3, "Hendel's Mother": 3, 'Chew Bawka': 3, 'Weasma and Clawnk': 3, Layonardo: 3,
  };
  const dealt = new Set<string>();
  for (let seed = 1; seed <= 300; seed++) {
    const state = createGame(baseConfig({ difficulty: 1, rng: seededRng(seed) }));
    state.players.forEach((p, i) => {
      const [name] = p.lootDrops;
      dealt.add(name);
      assert.equal(p.lootDrops.length, 1);
      assert.equal(lootUsesLeft(p, name), full[name] ?? 0, name);
      assert.equal(p.attackStrength, plain.players[i].attackStrength + (name === 'Ursula Bone' ? 1 : 0));
      assert.equal(p.health, plain.players[i].health + (name === 'Shere Corn' ? 1 : 0));
      assert.equal(p.maxHealth, p.health);
    });
  }
  assert.deepEqual([...dealt].sort(), Object.keys(PREDATOR_LOOT).sort());
});

test('Brass Knuckles and Signature Cloak last through levelling up and coming back from the dead', () => {
  const plain = p1Of(createGame(baseConfig()));
  const boosted = grantLootDrop(grantLootDrop(plain, 'Ursula Bone'), 'Shere Corn');
  for (const meals of [5, 50]) {
    const [without, withLoot] = [addMeals(plain, meals), addMeals(boosted, meals)];
    assert.ok(without.stage > 1);
    assert.equal(withLoot.attackStrength, without.attackStrength + 1);
    assert.equal(withLoot.maxHealth, without.maxHealth + 1);
    assert.equal(withLoot.health, without.health + 1);
  }
  const revive = (player: typeof plain) => {
    const start = createGame(baseConfig());
    const dead = { ...player, alive: false, pendingRevivalChoices: ['Atilla the Hen'] };
    return p1Of(completeRevival({ ...start, players: start.players.map((p) => (p.id === 'p1' ? dead : p)) }, 'p1', 'Atilla the Hen'));
  };
  assert.equal(revive(boosted).attackStrength, revive(plain).attackStrength + 1);
  assert.equal(revive(boosted).maxHealth, revive(plain).maxHealth + 1);
  assert.equal(revive(boosted).health, revive(boosted).maxHealth);
});

test('a second copy of a card adds its uses, and using one keeps the other', () => {
  const start = createGame(baseConfig());
  const twice = grantLootDrop(grantLootDrop(p1Of(start), 'Professor Moltiarty'), 'Professor Moltiarty');
  const target = start.predators.find((p) => p.name === 'Professor Moltiarty')!;
  const state = { ...start, players: start.players.map((p) => (p.id === 'p1' ? { ...twice, location: target.location } : p)) };
  const after = useGasMask(state, 'p1', target.name);
  assert.equal(lootUsesLeft(p1Of(after), 'Professor Moltiarty'), 1);
});
