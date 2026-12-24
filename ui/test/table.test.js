import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMyTurn, turnLabel } from '../src/turnCue.js';
import { newReactions } from '../src/reactions.js';
import { WEATHER_WITH_LOOKS } from '../src/moments.js';
import { soundscape, CALLS, WEATHER_WITH_AMBIENCE } from '../src/ambience.js';

const game = (over = {}) => ({
  gameOver: false,
  turnOrder: ['p2', 'p1'],
  currentPlayerIndex: 0,
  players: [{ id: 'p1', alive: true }, { id: 'p2', alive: true }],
  ...over,
});

test('only the player who can act is told it is their turn', () => {
  assert.equal(isMyTurn(game(), 'p2'), true);
  assert.equal(isMyTurn(game(), 'p1'), false);
  assert.equal(isMyTurn(game({ gameOver: true }), 'p2'), false);
  assert.equal(isMyTurn(game({ players: [{ id: 'p1', alive: true }, { id: 'p2', alive: false }] }), 'p2'), false);
});

test('a solo game never announces turns', () => {
  assert.equal(isMyTurn(game({ turnOrder: ['p1'], players: [{ id: 'p1', alive: true }] }), 'p1'), false);
});

test('the turn label names the player', () => {
  const names = { p1: 'Ann', p2: 'Chris' };
  assert.equal(turnLabel(game(), 'p2', names), 'Your turn');
  assert.equal(turnLabel(game(), 'p1', names), 'Chris’ turn');
  assert.equal(turnLabel(game({ currentPlayerIndex: 1 }), 'p2', names), 'Ann’s turn');
});

test('a reaction counts as new once, and again when the same one is resent', () => {
  const latest = { p1: { key: 'clap', id: 'a' }, p2: { key: 'laugh', id: 'b' } };
  assert.deepEqual(newReactions({ p1: 'a' }, latest), [{ playerId: 'p2', key: 'laugh', id: 'b' }]);
  assert.deepEqual(newReactions({ p1: 'a', p2: 'b' }, latest), []);
  assert.equal(newReactions({ p1: 'a', p2: 'b' }, { ...latest, p1: { key: 'clap', id: 'c' } }).length, 1);
});

test('unknown or broken reactions are ignored', () => {
  assert.deepEqual(newReactions({}, { p1: { key: 'from-a-newer-version', id: 'a' }, p2: null, p3: 'junk' }), []);
});

test('every Weather Card and season has a background sound, made of real parts', () => {
  assert.deepEqual([...WEATHER_WITH_AMBIENCE].sort(), [...WEATHER_WITH_LOOKS].sort());
  for (const season of ['Spring', 'Summer', 'Fall']) {
    for (const weather of [null, ...WEATHER_WITH_AMBIENCE]) {
      const { air, calls } = soundscape(season, weather);
      assert.ok(Object.keys(air).length > 0);
      for (const call of Object.keys(calls)) assert.ok(CALLS[call], call);
    }
  }
  assert.ok(soundscape('Spring', 'Sunny').calls.songbird);
  assert.equal(soundscape('Spring', 'Pouring Rain').calls.songbird, undefined, 'birds go quiet in the rain');
});
