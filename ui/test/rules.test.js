import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, createGame, WEATHER_EFFECTS, seasonCardList } from '../src/engine.js';
import { cannotBecause, mostToEat, mostToHeal, worksHere } from '../src/rules.js';
import { plainProblem } from '../src/plainProblem.js';

const KEYS = ['forage', 'eat', 'layEgg', 'heal', 'brood', 'move', 'drawCard'];
const names = { p1: 'Brent', p2: 'Morgan' };

function game(over = {}) {
  const state = createGame({
    players: [
      { id: 'p1', chickenName: 'Annie Yolkley', startingLocation: 'Coop' },
      { id: 'p2', chickenName: 'Cluck Norris', startingLocation: 'Coop' },
    ],
    difficulty: 5,
    predators: { regular: ['Hens Gruber', 'Weasma and Clawnk', 'Chicksune'], boss: 'Ursula Bone' },
    eggspansion: false,
    rng: () => 0.5,
  });
  state.weather = { ...state.weather, active: null };
  state.actionsRemainingThisTurn = 2;
  state.currentPlayerIndex = state.turnOrder.indexOf('p1');
  Object.assign(state.players.find((p) => p.id === 'p1'), { food: 5, eggs: 2, maxHealth: 5, health: 2, ...over });
  return state;
}
const me = (state) => state.players.find((p) => p.id === 'p1');
const weather = (test) => {
  for (const season of ['Spring', 'Summer', 'Fall']) {
    const cardIndex = seasonCardList(season.toLowerCase(), false).findIndex((c) => test(WEATHER_EFFECTS[c.name] ?? {}));
    if (cardIndex >= 0) return { season, cardIndex };
  }
};
const ACTIONS = {
  forage: { type: 'forage' },
  eat: { type: 'eat', amount: 1 },
  layEgg: { type: 'layEgg' },
  heal: { type: 'heal', amount: 1 },
  brood: { type: 'brood', targetPlayerId: 'p2' },
  move: { type: 'move', destination: 'Badlands' },
  drawCard: { type: 'drawCard' },
};

test('the buttons say no exactly when the rules do', () => {
  let checked = 0;
  for (const stage of [1, 2, 3])
    for (const location of ['Coop', 'Golden Gables'])
      for (const over of [{}, { food: 0, eggs: 0 }, { health: 5 }, { statusEffectsUntilNextEggExchange: ['cannotEat', 'cannotHeal', 'cannotLeaveLocation'] }])
        for (const someoneOut of [false, true])
          for (const active of [null, weather((w) => w.onForageCost), weather((w) => w.allowsEatInside)]) {
            const state = game({ stage, location, ...over });
            state.actionsRemainingThisTurn = 1;
            state.weather.active = active;
            state.players.find((p) => p.id === 'p2').alive = !someoneOut;
            for (const key of KEYS) {
              if (key === 'move' && active) continue; // the weather shuts places, not the button
              if (key === 'heal' && over.health === 5) continue; // allowed, but a waste
              let refused = null;
              try {
                applyAction(state, { playerId: 'p1', ...ACTIONS[key] });
              } catch (e) {
                refused = e.message;
              }
              const why = cannotBecause(state, me(state), key);
              assert.equal(!!why, !!refused, `${key}, stage ${stage}, ${location}, ${JSON.stringify(over)}: ${why?.full} / ${refused}`);
              checked++;
            }
          }
  assert.ok(checked > 500);
});

test('a chick eats and heals one at a time, however much food it has', () => {
  const amounts = [1, 2, 3].map((stage) => [mostToEat(me(game({ stage }))), mostToHeal(me(game({ stage })))]);
  assert.deepEqual(amounts, [[1, 1], [2, 2], [0, 3]]);
  for (const type of ['eat', 'heal']) {
    const state = game({ stage: 1, location: type === 'eat' ? 'Badlands' : 'Coop' });
    assert.throws(() => applyAction(state, { type, playerId: 'p1', amount: 2 }));
  }
});

test('where each action works', () => {
  const inside = KEYS.filter((k) => worksHere(game(), me(game()), k));
  assert.deepEqual(inside, ['layEgg', 'heal', 'brood', 'move', 'drawCard']);
});

test('attacking needs something to attack, and food', () => {
  const state = game({ location: 'Coop' });
  state.grubDecks.inside.faceUp = null;
  assert.equal(cannotBecause(state, me(state), 'attack').short, 'nothing here');
  state.grubDecks.inside.faceUp = { cardId: 4, currentHealth: 2 };
  assert.equal(cannotBecause(state, me(state), 'attack'), null);
  me(state).food = 0;
  assert.equal(cannotBecause(state, me(state), 'attack').short, 'needs food');
  state.grubDecks.inside.faceUp.currentHealth = 0;
  assert.equal(cannotBecause(state, me(state), 'attack'), null);
});

test('refusals read as plain sentences to the one who tried', () => {
  const say = (message) => plainProblem(message, names, 'p1');
  assert.equal(say("It is not p1's turn"), 'It isn’t your turn.');
  assert.equal(say('p1 does not have 2 food to Eat'), 'You don’t have enough food for that. It takes 2.');
  assert.equal(say('p2 does not have 2 food to attack with'), 'Morgan doesn’t have enough food for that. It takes 2.');
  assert.equal(say('p1 does not have an egg to Brood'), 'You don’t have enough eggs for that. It takes 1.');
  assert.equal(say('p2 must be nearby p1 to receive from the stash'), 'Morgan isn’t where you are.');
  assert.equal(say('p1 must be nearby Chicksune to Attack'), 'Chicksune isn’t where you are.');
  assert.equal(say('Chicksune must be nearby to use Gas Mask on it'), 'Chicksune isn’t where you are.');
  assert.equal(say('Lay Egg requires being Inside (the Coop)'), 'You can only lay an egg in the Coop.');
  assert.equal(say('Badlands cannot be entered right now (Fog)'), 'You can’t go into Badlands while Fog lasts.');
  assert.equal(say('Something new about p2'), 'Something new about Morgan.');
});
