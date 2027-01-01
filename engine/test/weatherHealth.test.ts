// Owl Coopone's "During [weather], Predator has +N health": real health that
// arrives with the weather and leaves with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/setup.js';
import { applyAction } from '../src/reducer.js';
import { advanceDay, endTurn } from '../src/turn.js';
import { resolveCombat } from '../src/combat.js';
import { predatorHealthLost, syncWeatherHealth } from '../src/weatherHealth.js';
import { seasonCardList } from '../src/data.js';
import { GameState, Season, Stage } from '../src/types.js';
import { baseConfig } from './testHelpers.js';

const OWL = 'Owl Coopone';
const owlIn = (s: GameState) => s.predators.find((p) => p.name === OWL)!;
const hearts = (s: GameState) => [owlIn(s).health, owlIn(s).maxHealth];

function card(season: Season, name: string, eggspansion = false): { season: Season; cardIndex: number } {
  const cardIndex = seasonCardList(season.toLowerCase() as 'spring' | 'summer' | 'fall', eggspansion).findIndex((c) => c.name === name);
  assert.ok(cardIndex >= 0, `${name} not found`);
  return { season, cardIndex };
}

// A one-player game (unless told otherwise) with the player standing next to Owl Coopone.
function game(stage: Stage, season: Season, weather: string, { players = 1, damage = 0, eggspansion = false } = {}): GameState {
  const config = baseConfig({ eggspansion, predators: { regular: ['Sal Moe Nella', 'Professor Moltiarty', OWL], boss: 'Ursula Bone' } });
  const s = createGame({ ...config, players: config.players.slice(0, players) });
  const base = (stage + 1) * players;
  return syncWeatherHealth({
    ...s,
    season,
    weather: { ...s.weather, active: card(season, weather, eggspansion) },
    players: s.players.map((p) => ({ ...p, location: owlIn(s).location, food: 20, health: 20, maxHealth: 20, attackStrength: 6 })),
    predators: s.predators.map((p) => (p.name === OWL ? { ...p, stage, health: base - damage, maxHealth: base, weatherHealthBonus: 0 } : p)),
  });
}

test('each stage has its bonus health in its own weather, and not in others', () => {
  assert.deepEqual(hearts(game(1, 'Spring', 'Nighttime')), [4, 4]);
  assert.deepEqual(hearts(game(1, 'Spring', 'Fair')), [2, 2]);
  assert.deepEqual(hearts(game(2, 'Summer', 'Sunny')), [6, 6]);
  assert.deepEqual(hearts(game(2, 'Summer', 'Lightning Storm')), [3, 3]);
  assert.deepEqual(hearts(game(3, 'Fall', 'Snow')), [8, 8]);
});

test('the bonus is a flat number, not multiplied by the players', () => {
  assert.deepEqual(hearts(game(2, 'Summer', 'Sunny', { players: 2 })), [9, 9]);
});

test('a hit takes off its full strength and nothing heals back', () => {
  const s = game(2, 'Summer', 'Sunny');
  const once = applyAction(s, { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: OWL, attackStrength: 4 });
  assert.deepEqual(hearts(once), [2, 6]);
  const twice = resolveCombat(once, 'p1', 'predator', OWL, 2);
  assert.equal(owlIn(twice).defeated, true);
});

test('Nighttime still adds 1 to the stage 1 return attack', () => {
  const lost = (s: GameState) => 20 - resolveCombat(s, 'p1', 'predator', OWL, 1).players[0].health;
  assert.equal(lost(game(1, 'Spring', 'Nighttime')), lost(game(1, 'Spring', 'Fair')) + 1);
});

test('drawing new weather adds or removes the bonus, and damage stays dealt', () => {
  const draw = (s: GameState, weather: string) =>
    advanceDay(
      { ...s, day: 2, weather: { ...s.weather, seasonDecks: { ...s.weather.seasonDecks, Summer: [card('Summer', weather).cardIndex] } } },
      { discardSide: 'inside' },
    );
  assert.deepEqual(hearts(draw(game(2, 'Summer', 'Lightning Storm', { damage: 1 }), 'Sunny')), [5, 6]);

  const sunny = game(2, 'Summer', 'Sunny', { damage: 1 });
  const over = draw(sunny, 'Lightning Storm');
  assert.deepEqual(hearts(over), [2, 3]);
  assert.equal(predatorHealthLost(owlIn(sunny), owlIn(over)), 0); // the weather's doing, not a hit
});

test('the weather ending never defeats it: 1 health is left', () => {
  const s = applyAction(game(2, 'Summer', 'Sunny'), { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: OWL, attackStrength: 5 });
  const after = syncWeatherHealth({ ...s, weather: { ...s.weather, active: card('Summer', 'Lightning Storm') } });
  assert.deepEqual(hearts(after), [1, 3]);
  assert.equal(owlIn(after).defeated, false);
});

test('growing a stage moves it from one weather bonus to the next', () => {
  const night = game(1, 'Spring', 'Nighttime', { damage: 1 });
  const summer = advanceDay(
    { ...night, day: 7, weather: { ...night.weather, seasonDecks: { ...night.weather.seasonDecks, Summer: [card('Summer', 'Sunny').cardIndex] } } },
    { discardSide: 'inside' },
  );
  assert.equal(owlIn(summer).stage, 2);
  assert.deepEqual(hearts(summer), [5, 6]);
});

test("Mudslide: the bonus goes by the weather of whoever's turn it is", () => {
  const s = game(2, 'Summer', 'Mudslide', { players: 2, eggspansion: true });
  const dealt = syncWeatherHealth({
    ...s,
    players: s.players.map((p) => ({ ...p, personalWeatherOverride: card('Summer', p.id === 'p1' ? 'Sunny' : 'Lightning Storm', true) })),
  });
  assert.deepEqual(hearts(dealt), [9, 9]); // p1: Sunny
  assert.deepEqual(hearts(endTurn(dealt)), [6, 6]); // p2: Lightning Storm
});

test('a game saved before the bonus was real health is put right, once', () => {
  const s = game(2, 'Summer', 'Sunny');
  const old = { ...s, predators: s.predators.map(({ weatherHealthBonus: _, ...p }) => (p.name === OWL ? { ...p, health: 3, maxHealth: 3 } : p)) };
  const loaded = syncWeatherHealth(old);
  assert.deepEqual(hearts(loaded), [6, 6]);
  assert.equal(syncWeatherHealth(loaded), loaded);
});
