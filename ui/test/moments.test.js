import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advanceDay, endTurn, startTurn, addMeals, applyAction, loadWeather, loadPredators } from '../../engine/dist/src/index.js';
import { findMoments, wasAway, endingText, splitLoot, weatherLook, WEATHER_WITH_LOOKS } from '../src/moments.js';
import { attackId } from '../src/saveQueue.js';

const newGame = () =>
  createGame({
    players: [{ id: 'p1', chickenName: 'Wyatt Chirp' }, { id: 'p2', chickenName: 'Beowing' }],
    difficulty: 4,
    eggspansion: false,
    rng: () => 0.5,
    predators: { regular: ['Eggsmeralda', 'Sal Moe Nella', 'Cleopoultra'], boss: 'Ursula Bone' },
  });
const kinds = (a, b) => findMoments(a, b).map((m) => m.kind);
const withPlayer = (s, id, patch) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
const withPredators = (s, fn) => ({ ...s, predators: s.predators.map((p) => ({ ...p, ...fn(p) })) });

// One attack from full strength that finishes `name` off.
function finishOff(state, name) {
  const target = state.predators.find((p) => p.name === name);
  const ready = withPredators(withPlayer(state, 'p1', { location: target.location, food: 9, health: 9 }), (p) => (p.name === name ? { health: 1, revealed: true } : {}));
  const before = { ...ready, currentPlayerIndex: ready.turnOrder.indexOf('p1'), actionsRemainingThisTurn: 2 };
  return [before, applyAction(before, { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: name, attackStrength: 1 })];
}

test('an ordinary change is not a moment', () => {
  const s = newGame();
  assert.deepEqual(kinds(s, startTurn(s)), []);
  assert.deepEqual(kinds(s, endTurn(startTurn(s))), []);
});

test('growing up is a moment, with before and after', () => {
  const s = newGame();
  const p1 = s.players.find((p) => p.id === 'p1');
  const [m, ...others] = findMoments(s, withPlayer(s, 'p1', addMeals(p1, 5)));
  assert.equal(others.length, 0);
  assert.equal(m.kind, 'levelUp');
  assert.deepEqual([m.was.stage, m.now.stage, m.was.maxHealth, m.now.maxHealth], [1, 2, 3, 4]);
});

test('coming back as a different bird is not growing up', () => {
  const s = newGame();
  assert.deepEqual(kinds(s, withPlayer(s, 'p1', { chickenName: 'Chickira', stage: 2 })), []);
});

test('a predator falling names who took the loot', () => {
  const [before, after] = finishOff(newGame(), 'Eggsmeralda');
  const [m, ...others] = findMoments(before, after);
  assert.deepEqual([m.kind, m.predatorName, m.killerId, others.length], ['defeat', 'Eggsmeralda', 'p1', 0]);
});

test('the third predator falling turns over the boss, after its own scene', () => {
  const s = withPredators(newGame(), (p) => (p.isBoss || p.name === 'Eggsmeralda' ? {} : { defeated: true, health: 0 }));
  assert.deepEqual(kinds(...finishOff(s, 'Eggsmeralda')), ['defeat', 'boss']);
});

test('the boss falling ends the game', () => {
  const s = withPredators(newGame(), (p) => (p.isBoss ? { revealed: true } : { defeated: true, health: 0 }));
  const [before, after] = finishOff(s, 'Ursula Bone');
  assert.deepEqual(kinds(before, after), ['defeat', 'ending']);
  assert.match(endingText(after), /All 4 Predators/);
});

test('a new season lists the predators that grew, and leaves its weather for the day-end panel', () => {
  const s = withPredators({ ...newGame(), day: 7, phase: 3 }, (p) => (p.name === 'Cleopoultra' ? { defeated: true } : {}));
  const [m, ...others] = findMoments(s, advanceDay(s, { discardSide: 'inside' }));
  assert.equal(others.length, 0);
  assert.deepEqual([m.kind, m.from, m.state.season], ['season', 'Spring', 'Summer']);
  assert.deepEqual(m.grown.map((g) => [g.now.name, g.was.stage, g.now.stage]).sort(), [['Eggsmeralda', 1, 2], ['Sal Moe Nella', 1, 2]]);
});

test('running out of days is a defeat', () => {
  const s = { ...newGame(), season: 'Fall', day: 7, phase: 3 };
  const after = advanceDay(s, { discardSide: 'inside' });
  assert.deepEqual(kinds(s, after), ['ending']);
  assert.match(endingText(after), /3rd season ended/);
});

test('weather changed in the middle of a day is a moment', () => {
  const s = newGame();
  const [next, ...rest] = s.weather.seasonDecks.Spring;
  const redrawn = { ...s, weather: { active: { season: 'Spring', cardIndex: next }, seasonDecks: { ...s.weather.seasonDecks, Spring: rest } } };
  assert.deepEqual(kinds(s, redrawn), ['weather']);
});

test('taking back a rejected action is never a moment', () => {
  const s = withPredators({ ...newGame(), day: 7, phase: 3 }, (p) => (p.isBoss || p.name === 'Eggsmeralda' ? {} : { defeated: true, health: 0 }));
  const [before, after] = finishOff(s, 'Eggsmeralda');
  assert.deepEqual(kinds(after, before), []);
  assert.deepEqual(kinds(advanceDay(s, { discardSide: 'inside' }), s), []);
});

test('the same event has the same id when it arrives again', () => {
  const [before, after] = finishOff(newGame(), 'Eggsmeralda');
  const saved = JSON.parse(JSON.stringify(after));
  assert.deepEqual(findMoments(before, after).map((m) => m.id), findMoments(before, saved).map((m) => m.id));
});

test('attacks are told apart by what happened and how many times', () => {
  const hit = { type: 'combatOutcome', playerId: 'p1', damageDealt: 1 };
  const other = { type: 'combatOutcome', playerId: 'p2', damageDealt: 1 };
  const again = { damageDealt: 1, playerId: 'p1', type: 'combatOutcome' };
  const log = [hit, other, again];
  assert.notEqual(attackId(log, hit), attackId(log, again));
  // Someone else's attack slotting in ahead doesn't rename mine.
  assert.equal(attackId([hit], hit), attackId([other, again], again));
});

test('missing more than a day counts as away', () => {
  const s = newGame();
  assert.equal(wasAway(s, { ...s, day: 2 }), false);
  assert.equal(wasAway(s, { ...s, day: 3 }), true);
  assert.equal(wasAway({ ...s, day: 7 }, { ...s, season: 'Summer', day: 1 }), false);
});

test('every Loot Drop has a name and a text, and every Weather Card a look', () => {
  for (const p of loadPredators()) {
    const { name, text } = splitLoot(p.lootDrop);
    assert.ok(name && text, p.name);
  }
  const { seasons, eggspansion } = loadWeather();
  for (const card of [...Object.values(seasons).flat(), ...eggspansion]) assert.ok(WEATHER_WITH_LOOKS.includes(card.name), card.name);
  assert.ok(weatherLook('Something new').sky);
});

test('a game someone called off has no ending scene', () => {
  const s = newGame();
  assert.deepEqual(kinds(s, { ...s, gameOver: true }), ['ending']);
  assert.deepEqual(kinds(s, { ...s, gameOver: true, endedEarlyBy: 'p2' }), []);
});
