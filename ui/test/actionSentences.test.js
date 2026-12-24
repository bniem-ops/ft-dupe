import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionSentence } from '../src/actionSentences.js';

const nameOf = (id) => ({ p1: 'Ann', p2: 'Bo' })[id] ?? id;

test('names the card, the damage and the cost', () => {
  const action = {
    type: 'playBonusCard', playerId: 'p1', cardHandIndex: 0,
    effects: { cardName: '-2 health -> -2 enemy health', target: { name: 'Cleopoultra', damage: 2, defeated: true }, changes: [{ playerId: 'p1', health: -2 }] },
  };
  assert.equal(actionSentence(action, nameOf), 'Ann played “-2 health -> -2 enemy health”. Cleopoultra took 2 damage. Defeated! Ann: −2 health.');
});

test('a Grub Reward explains itself, since the Grub’s name alone does not', () => {
  const action = { type: 'useGrubReward', playerId: 'p1', effects: { cardName: 'Wild Grain', changes: [{ playerId: 'p1', food: 2 }] } };
  assert.equal(actionSentence(action, nameOf), 'Ann used Wild Grain (+2 food). Ann: +2 food.');
});

test('entries from games already in progress still read sensibly', () => {
  assert.equal(actionSentence({ type: 'playBonusCard', playerId: 'p1', cardHandIndex: 0 }, nameOf), 'Ann played a Bonus Card.');
  assert.equal(actionSentence({ type: 'useGrubReward', playerId: 'p1', grubHandIndex: 0 }, nameOf), 'Ann used a Grub Reward.');
});
