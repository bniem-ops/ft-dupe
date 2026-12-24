import test from 'node:test';
import assert from 'node:assert/strict';
import { createSaveQueue, withFixedRolls, assertSameChoice, assertSameTurn, newLogEntries } from '../src/saveQueue.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// A stand-in database shared by several devices. Each save waits for
// release() so a test can decide who gets there first.
function table(state) {
  let doc = { rev: 0, state };
  const devices = [];
  const gates = [];
  function join({ timeoutMs } = {}) {
    const views = [];
    const errors = [];
    const queue = createSaveQueue({
      timeoutMs,
      save: async (id, intent) => {
        await new Promise((resolve, reject) => gates.push({ resolve, reject }));
        const changes = intent(doc);
        if (changes) {
          doc = { ...doc, ...changes, rev: doc.rev + 1 };
          for (const d of devices) d.receive(doc);
        }
        return doc;
      },
      onView: (v) => views.push(v),
      onError: (e, outran) => errors.push({ message: e.message, outran }),
    });
    devices.push(queue);
    queue.receive(doc);
    return { queue, views, errors, shown: () => views.at(-1).state };
  }
  return { join, gates, saved: () => doc.state };
}

const add = (field, amount) => (view) => {
  const total = view.state[field] + amount;
  if (total < 0) throw new Error(`not enough ${field}`);
  return { state: { ...view.state, [field]: total } };
};

test('two devices acting at once both count, on every screen', async () => {
  const t = table({ food: 0, eggs: 0, config: {} });
  const a = t.join();
  const b = t.join();
  a.queue.submit(add('food', 1));
  b.queue.submit(add('eggs', 1));
  assert.equal(a.shown().food, 1, 'the tap shows immediately');
  t.gates[1].resolve();
  await tick();
  assert.equal(a.shown().eggs, 0, 'held back while this device is still saving');
  t.gates[0].resolve();
  await tick();
  for (const s of [t.saved(), a.shown(), b.shown()]) assert.deepEqual([s.food, s.eggs], [1, 1]);
  assert.deepEqual([...a.errors, ...b.errors], []);
});

test('quick taps on one device save in order', async () => {
  const t = table({ food: 0, config: {} });
  const a = t.join();
  a.queue.submit(add('food', 3));
  a.queue.submit(add('food', -2));
  assert.equal(a.shown().food, 1);
  t.gates[0].resolve();
  await tick();
  t.gates[1].resolve();
  await tick();
  assert.equal(t.saved().food, 1);
  assert.equal(a.shown().food, 1);
});

test('an action someone else made impossible is undone and reported, with whatever followed it', async () => {
  const t = table({ food: 1, turns: 0, config: {} });
  const a = t.join();
  const b = t.join();
  a.queue.submit(add('food', -1));
  a.queue.submit(add('turns', 1));
  b.queue.submit(add('food', -1));
  t.gates[1].resolve();
  await tick();
  t.gates[0].resolve();
  await tick();
  assert.deepEqual(a.errors, [{ message: 'not enough food', outran: true }]);
  assert.deepEqual([a.shown().food, a.shown().turns], [0, 0]);
  assert.equal(t.gates.length, 2, 'the follow-up was never sent');
});

test('a failed or hung save puts the board back and lets play continue', async () => {
  const t = table({ food: 0, config: {} });
  const a = t.join({ timeoutMs: 20 });
  a.queue.submit(add('food', 1));
  t.gates[0].reject(new Error('unavailable'));
  await tick();
  assert.deepEqual(a.errors, [{ message: 'unavailable', outran: false }]);
  assert.equal(a.shown().food, 0);

  a.queue.submit(add('food', 1));
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal(a.errors.length, 2);
  assert.equal(a.shown().food, 0);

  a.queue.submit(add('food', 5));
  t.gates[2].resolve();
  await tick();
  assert.equal(t.saved().food, 5);
});

test('an action that is not allowed on the board as shown throws and sends nothing', () => {
  const t = table({ food: 0, config: {} });
  const a = t.join();
  assert.throws(() => a.queue.submit(add('food', -1)), /not enough food/);
  assert.equal(t.gates.length, 0);
});

test('a retry reuses the same rolls', () => {
  let n = 0;
  const roll = withFixedRolls((view) => ({ state: { ...view.state, roll: view.state.config.rng() } }), () => ++n);
  const first = roll({ state: { config: {} } }).state;
  assert.equal(roll({ state: { config: {} } }).state.roll, first.roll);
  assert.notEqual(first.config.rng(), first.roll, 'later actions roll fresh');
});

const board = (over = {}) => ({
  season: 'Spring',
  day: 1,
  currentPlayerIndex: 0,
  players: [{ id: 'p1', bonusCardHand: [4, 9], grubHand: [] }],
  predators: [{ name: 'Fox', stage: 1, defeated: false }],
  grubDecks: { inside: { faceUp: { cardId: 3, currentHealth: 2 }, discard: [] }, outside: { faceUp: null, discard: [] } },
  bonusDeck: { drawPile: [1, 2, 3], discard: [] },
  ...over,
});

test('a retry never plays a different card or hits a different target', () => {
  const play = { type: 'playBonusCard', playerId: 'p1', cardHandIndex: 0 };
  assertSameChoice(board(), board({ players: [{ id: 'p1', bonusCardHand: [4, 9, 12], grubHand: [] }] }), play);
  assert.throws(() => assertSameChoice(board(), board({ players: [{ id: 'p1', bonusCardHand: [9], grubHand: [] }] }), play));

  const hitGrub = { type: 'attack', playerId: 'p1', targetType: 'grub', targetId: 'inside' };
  const withGrub = (faceUp) => board({ grubDecks: { inside: { faceUp, discard: [] }, outside: { faceUp: null, discard: [] } } });
  assertSameChoice(board(), withGrub({ cardId: 3, currentHealth: 1 }), hitGrub);
  assert.throws(() => assertSameChoice(board(), withGrub({ cardId: 7, currentHealth: 2 }), hitGrub));

  const hitFox = { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: 'Fox' };
  assert.throws(() => assertSameChoice(board(), board({ predators: [{ name: 'Fox', stage: 1, defeated: true }] }), hitFox));

  assertSameTurn(board(), board());
  assert.throws(() => assertSameTurn(board(), board({ currentPlayerIndex: 1 })));
});

test('only log entries not seen before count as new', () => {
  const forage = { type: 'forage', playerId: 'p1' };
  const mine = { type: 'combatRoll', roll: 5, kind: 'fogDodge', note: undefined };
  const theirs = { type: 'combatRoll', roll: 2, kind: 'revive' };
  // Theirs landed first, and mine came back in the database's key order.
  assert.deepEqual(newLogEntries([forage, mine], [forage, theirs, { kind: 'fogDodge', roll: 5, type: 'combatRoll' }]), [theirs]);
  assert.deepEqual(newLogEntries([forage], [forage, forage]), [forage], 'a repeat of the same action is new');
  assert.deepEqual(newLogEntries([forage, mine], [forage]), []);
});
