import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exchangeToday, exchangeBlock, stillChoosing } from '../src/dayEnd.js';
import { cardUses, lootUse } from '../src/cardUses.js';
import { BONUS_CARD_EFFECTS, GRUB_REWARDS, PREDATOR_LOOT, WEATHER_EFFECTS, seasonCardList } from '../src/engine.js';

const hen = (id, over = {}) => ({
  id,
  alive: true,
  eggs: 2,
  chickenName: 'Cluckleberry Finn',
  stage: 1,
  statusEffectsUntilNextEggExchange: [],
  pendingWeatherImmuneUntilNextTurn: false,
  permanentWeatherImmuneUntilNextCard: false,
  ...over,
});
const game = (over = {}) => ({ season: 'Spring', day: 5, config: { eggspansion: false }, weather: { active: null }, players: [hen('p1'), hen('p2'), hen('p3')], ...over });
// Whichever card it is that skips the exchange.
const rain = () => {
  for (const season of ['Spring', 'Summer', 'Fall']) {
    const cardIndex = seasonCardList(season.toLowerCase(), false).findIndex((c) => WEATHER_EFFECTS[c.name]?.skipNextEggExchange);
    if (cardIndex >= 0) return { active: { season, cardIndex } };
  }
};

test('eggs are swapped as days 2, 5 and 7 end, but not on the last day of the game', () => {
  const days = (season) => [1, 2, 3, 4, 5, 6, 7].filter((day) => exchangeToday(game({ season, day })));
  assert.deepEqual(days('Spring'), [2, 5, 7]);
  assert.deepEqual(days('Fall'), [2, 5]);
});

test('the day waits for everyone who still has a choice to make', () => {
  const ids = (state, chosen, skipped) => stillChoosing(state, chosen, 'p3', skipped).map((p) => p.id);
  assert.deepEqual(ids(game(), {}), ['p1', 'p2']); // never the one ending the day
  assert.deepEqual(ids(game(), { p1: 0 }), ['p2']); // keeping them all is a choice too
  assert.deepEqual(ids(game(), { p1: 1 }, ['p2']), []);
  assert.deepEqual(ids(game({ day: 4 }), {}), []);
});

test('nobody waits for a player who has nothing to choose', () => {
  const state = game({
    players: [hen('p1', { eggs: 0 }), hen('p2', { alive: false }), hen('p3'), hen('p4', { statusEffectsUntilNextEggExchange: ['cannotParticipateInEggExchange'] })],
  });
  assert.deepEqual(stillChoosing(state, {}, 'p3'), []);
  assert.equal(exchangeBlock(state, state.players[0]), 'noEggs');
  assert.equal(exchangeBlock(state, state.players[3]), 'predator');
  assert.equal(exchangeBlock(state, state.players[2]), null);
});

test('rain stops the exchange, except for a player sheltering from it', () => {
  const state = game({ weather: rain(), players: [hen('p1'), hen('p2', { pendingWeatherImmuneUntilNextTurn: true }), hen('p3')] });
  assert.equal(exchangeBlock(state, state.players[0]), 'rain');
  assert.deepEqual(stillChoosing(state, {}, 'p3').map((p) => p.id), ['p2']);
});

test('every Bonus Card and Grub Reward has a button that says what it does', () => {
  for (const [name, effect] of [...Object.entries(BONUS_CARD_EFFECTS), ...Object.entries(GRUB_REWARDS)]) {
    const uses = cardUses(effect);
    assert.ok(uses.length > 0, name);
    for (const { label } of uses) assert.ok(/^[A-Z]/.test(label) && !/undefined|NaN/.test(label), `${name}: ${label}`);
  }
});

test('Loot that can be used says how, and runs out', () => {
  for (const name of Object.keys(PREDATOR_LOOT)) {
    const use = lootUse(name, 1);
    if (!use || use.passive) continue;
    assert.ok(use.label, name);
    assert.ok(use.actionType || use.action({ who: 'p1', amount: 1, place: 'Coop' }).type, name);
  }
  assert.equal(lootUse('Cleopoultra', 0).spent, true);
  assert.equal(lootUse('Cleopoultra', 2).spent, false);
  assert.equal(lootUse('Chew Bawka', 1).left, '1 use left');
  assert.equal(lootUse('Chew Bawka', 0).spent, true);
  assert.deepEqual(lootUse('Hens Gruber', 2), { passive: true, left: '2 uses left', spent: false }); // works by itself
  assert.equal(lootUse('Owl Coopone'), null); // works by itself, and never runs out
});
