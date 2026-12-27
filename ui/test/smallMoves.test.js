import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advanceDay, endTurn, startTurn, applyAction, loadBonusCards, loadGrubCards } from '../../engine/dist/src/index.js';
import { readStep, findSmallMoves, pendingGains, dieCaption, productionResult } from '../src/smallMoves.js';
import { seasonCardList } from '../../engine/dist/src/index.js'; // for the weather in the dice tests

const newGame = () => {
  const s = createGame({
    players: [{ id: 'p1', chickenName: 'Wyatt Chirp' }, { id: 'p2', chickenName: 'Beowing' }],
    difficulty: 4,
    eggspansion: false,
    rng: () => 0.99,
    predators: { regular: ['Eggsmeralda', 'Sal Moe Nella', 'Cleopoultra'], boss: 'Ursula Bone' },
  });
  return { ...s, turnOrder: ['p1', 'p2'], currentPlayerIndex: 0, actionsRemainingThisTurn: 9, weather: { ...s.weather, active: null } };
};
const withPlayer = (s, id, patch) => ({ ...s, players: s.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
const grownUp = { stage: 2, health: 2, maxHealth: 4, food: 3, eggs: 2 };
const saved = (s) => JSON.parse(JSON.stringify(s));
const movesOf = (before, after, played = new Set(), options) => {
  const step = readStep(before, after, played);
  return step && !step.reset ? findSmallMoves(before, after, step, options) : [];
};
const brief = (moves) => moves.map((m) => [m.kind, m.what, m.amount, m.from].filter((x) => x != null).join(' '));

test('moving walks the token from the old place to the new', () => {
  const s = newGame();
  const [m, ...others] = movesOf(s, applyAction(s, { type: 'move', playerId: 'p1', destination: 'Badlands' }));
  assert.deepEqual([m, others.length], [{ kind: 'walk', playerId: 'p1', from: s.players[0].location, to: 'Badlands' }, 0]);
});

test('each everyday action moves what it should', () => {
  const inside = withPlayer(newGame(), 'p1', { ...grownUp, location: 'Coop' });
  const outside = withPlayer(inside, 'p1', { location: 'Badlands' });
  const after = (s, action) => brief(movesOf(s, applyAction(s, { playerId: 'p1', ...action })));
  assert.deepEqual(after(outside, { type: 'forage' }), ['gain food 1 place']);
  assert.deepEqual(after(outside, { type: 'eat', amount: 2 }), ['spend food 2']);
  assert.deepEqual(after(inside, { type: 'heal', amount: 1 }), ['spend food 1']);
  assert.deepEqual(after(inside, { type: 'layEgg' }), ['gain eggs 1 chicken']);
  assert.deepEqual(after(inside, { type: 'drawCard' }), ['draw']);
});

test('a drawn card knows its place at the end of the hand', () => {
  const s = withPlayer(newGame(), 'p1', { bonusCardHand: [4, 4] });
  const [draw] = movesOf(s, applyAction(s, { type: 'drawCard', playerId: 'p1' }));
  assert.equal(draw.slot, 2);
});

test('a played card is shown by name, with what it gave coming from it', () => {
  const card = loadBonusCards().findIndex((c) => c.shorthand.startsWith('+2 egg'));
  const s = withPlayer(newGame(), 'p1', { bonusCardHand: [card] });
  const moves = movesOf(s, applyAction(s, { type: 'playBonusCard', playerId: 'p1', cardHandIndex: 0, option: 1 }));
  assert.deepEqual(brief(moves), ['play', 'gain eggs 2 card']);
  assert.equal(moves[0].name, loadBonusCards()[card].shorthand);
});

test('the production die rolls, and its egg comes out of it', () => {
  const s = withPlayer(newGame(), 'p2', grownUp);
  const moves = movesOf(s, startTurn(endTurn(s)));
  assert.deepEqual(brief(moves), ['die', 'gain eggs 1 die']);
  assert.equal(moves[0].settled, false);
  assert.equal(dieCaption(moves[0].entry).result, 'An egg!');
});

test('two production dice are both shown, with every egg they gave', () => {
  const annie = { chickenName: 'Annie Yolkley', stage: 3, health: 6, maxHealth: 6, eggs: 0 };
  const roll = (dice, patch) => {
    const s = endTurn(withPlayer(newGame(), 'p2', { ...annie, ...patch }));
    let i = 0;
    const moves = movesOf(s, startTurn({ ...s, config: { ...s.config, rng: () => (dice[i++] - 0.5) / 6 } }));
    return { brief: brief(moves), dice: productionResult(moves[0].entry).dice, result: dieCaption(moves[0].entry).result };
  };
  assert.deepEqual(roll([2, 5]), { brief: ['die', 'gain eggs 1 die'], dice: [{ roll: 2, hit: false }, { roll: 5, hit: true }], result: 'An egg!' });
  assert.deepEqual(roll([4, 5]).brief, ['die', 'gain eggs 2 die']);
  assert.equal(roll([4, 5]).result, '2 eggs!');
  assert.equal(roll([1, 2]).result, 'No egg');
  assert.equal(roll([2, 1], { grubHand: [{ cardId: loadGrubCards().findIndex((c) => c.name === 'Caterpillar'), currentHealth: 2, rewardUsed: false }] }).result, 'An egg! (+1 bonus)');
});

test('a production roll logged before every die was kept still reads', () => {
  const entry = { type: 'productionRoll', playerId: 'p1', roll: 2, threshold: 3, eggAmount: 1, gained: true };
  assert.deepEqual(productionResult(entry), { dice: [{ roll: 2, hit: true }], bonus: 0, eggs: 1 });
});

test('the day ending trades eggs for food and turns the Grub over', () => {
  const s = withPlayer({ ...newGame(), day: 2, currentPlayerIndex: 1 }, 'p1', grownUp);
  const moves = movesOf(s, advanceDay(s, { discardSide: 'inside', exchanges: [{ playerId: 'p1', amount: 2 }] }));
  const trade = moves.find((m) => m.kind === 'spend');
  assert.deepEqual([trade.what, trade.amount, trade.to, trade.buys > 0], ['eggs', 2, 'food', true]);
  assert.ok(moves.some((m) => m.kind === 'grub' && m.side === 'inside' && m.gone && m.turnsUp));
});

test('an attack leaves food and health to its scene', () => {
  const s = withPlayer(newGame(), 'p1', { ...grownUp, health: 4, location: 'Badlands' });
  const target = s.predators.find((p) => p.name === 'Eggsmeralda');
  const ready = withPlayer(s, 'p1', { location: target.location });
  const after = applyAction(ready, { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: target.name, attackStrength: 1 });
  assert.deepEqual(brief(movesOf(ready, after)), []);
});

test('growing up is left to its scene', () => {
  const s = newGame();
  assert.deepEqual(brief(movesOf(s, withPlayer({ ...s, actionLog: [{ type: 'eat', playerId: 'p1', amount: 1 }] }, 'p1', { stage: 2, health: 4, maxHealth: 4, mealCounter: 0 }))), []);
});

test('the save coming back shows nothing new', () => {
  const s = withPlayer(newGame(), 'p1', { location: 'Badlands' });
  const played = new Set();
  const after = applyAction(s, { type: 'forage', playerId: 'p1' });
  assert.equal(movesOf(s, after, played).length, 1);
  assert.equal(readStep(after, saved(after), played), null);
});

test('an action taken back and then heard about anyway plays once', () => {
  const s = withPlayer(newGame(), 'p1', { location: 'Badlands' });
  const played = new Set();
  const after = applyAction(s, { type: 'forage', playerId: 'p1' });
  assert.equal(movesOf(s, after, played).length, 1);
  assert.deepEqual(readStep(after, s, played), { reset: true });
  assert.equal(readStep(s, saved(after), played), null);
  // Doing the same thing again is a new action.
  assert.equal(movesOf(after, applyAction(after, { type: 'drawCard', playerId: 'p1' }), played).length, 1);
});

test('a turn ended twice by a retry plays once', () => {
  const s = newGame();
  const played = new Set();
  const next = startTurn(endTurn(s)); // chicks simply gain food
  assert.deepEqual(brief(movesOf(s, next, played)), ['gain food 1 place']);
  assert.deepEqual(readStep(next, s, played), { reset: true });
  assert.equal(readStep(s, saved(next), played), null);
});

test('a late save arriving with a teammate’s action only plays theirs', () => {
  const s = withPlayer(withPlayer(newGame(), 'p1', { location: 'Badlands' }), 'p2', { bonusCardHand: [loadBonusCards().findIndex((c) => c.shorthand.startsWith('+2 egg'))] });
  const played = new Set();
  const mine = applyAction(s, { type: 'forage', playerId: 'p1' });
  movesOf(s, mine, played);
  readStep(mine, s, played);
  const both = applyAction(mine, { type: 'playBonusCard', playerId: 'p2', cardHandIndex: 0, option: 1 });
  assert.deepEqual(brief(movesOf(s, saved(both), played)), ['play', 'gain eggs 2 card']);
});

test('a device that was away does not catch up piece by piece', () => {
  const s = newGame();
  assert.deepEqual(readStep(s, { ...s, day: 4 }, new Set()), { reset: true });
});

test('the numbers held back are exactly the ones on their way', () => {
  assert.deepEqual(
    pendingGains([
      { kind: 'gain', playerId: 'p1', what: 'eggs', amount: 2 },
      { kind: 'gain', playerId: 'p1', what: 'meals', amount: 1 },
      { kind: 'spend', playerId: 'p2', what: 'eggs', amount: 1, to: 'food', buys: 3 },
      { kind: 'spend', playerId: 'p2', what: 'food', amount: 1, to: 'hearts', heals: 1 },
      { kind: 'health', playerId: 'p1', amount: -2 },
    ]),
    [['p1', 'eggs', 2], ['p2', 'food', 3], ['p2', 'health', 1]],
  );
});

// --- Every roll gets its own die ---

const withWeather = (s, season, name) => ({ ...s, season, weather: { ...s.weather, active: { season, cardIndex: seasonCardList(season.toLowerCase(), false).findIndex((c) => c.name === name) } } });
const rolling = (s, ...dice) => {
  let i = 0;
  return { ...s, config: { ...s.config, rng: () => (dice[i++ % dice.length] - 0.5) / 6 } };
};
const labels = (moves) => moves.filter((m) => m.kind === 'die').map((m) => dieCaption(m.entry)).map((c) => `${c.title} | ${c.waiting} | ${c.result}`);

test('Tornado and production each get a labeled die, in the order rolled', () => {
  const s = rolling(withWeather(endTurn(withPlayer(newGame(), 'p2', grownUp)), 'Summer', 'Tornado'), 2, 5);
  assert.deepEqual(labels(movesOf(s, startTurn(s))), ['Tornado | 1–2: -1 action | -1 action', 'Production | Egg on 3+ | An egg!']);
});

test('Lightning at the end of one turn is not lost behind the next player’s production', () => {
  const s = rolling(withWeather(withPlayer(withPlayer(newGame(), 'p2', grownUp), 'p1', { ...grownUp, location: 'Badlands' }), 'Summer', 'Lightning Storm'), 1, 1);
  const moves = movesOf(s, startTurn(endTurn(s)));
  assert.deepEqual(labels(moves), ['Lightning Storm | 1–2: -1 health | -1 health', 'Production | Egg on 3+ | No egg']);
  assert.deepEqual(moves.filter((m) => m.kind === 'die').map((m) => m.entry.playerId), ['p1', 'p2']);
});

test('dice from an attack are left to its scene, unless scenes are off', () => {
  const s = withWeather(withPlayer(newGame(), 'p1', grownUp), 'Fall', 'Fog');
  const target = s.predators.find((p) => p.name === 'Eggsmeralda');
  const ready = rolling(withPlayer(s, 'p1', { location: target.location }), 1);
  const after = applyAction(ready, { type: 'attack', playerId: 'p1', targetType: 'predator', targetId: target.name, attackStrength: 1 });
  assert.deepEqual(labels(movesOf(ready, after)), []);
  assert.deepEqual(labels(movesOf(ready, after, new Set(), { showCombatRolls: true })), ['Fog | 1–2: the attack misses | The attack misses', 'Eggsmeralda’s effect | … | No effect']);
});

test('a roll for an ability says which one', () => {
  const s = rolling(withPlayer(newGame(), 'p1', { ...grownUp, chickenName: 'Eggatha Christie', location: 'Badlands' }), 3);
  const moves = movesOf(s, applyAction(s, { type: 'forage', playerId: 'p1' }));
  assert.deepEqual(labels(moves), ['The Forager | 3+: 2 food | 2 food']);
});
