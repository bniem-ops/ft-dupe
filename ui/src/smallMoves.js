// Works out what to move on the table when the game goes from one version to
// the next: a token walking, food and eggs changing hands, a card drawn or
// played, a Grub turning over, the production die. Compares states rather
// than hooking into the buttons, so everyone at the table sees the same
// thing whoever acted. Pure data in, pure data out: no DOM and no rules.
//
// Attacks and big moments have full-screen scenes (combatSteps.js and
// moments.js), so whatever those already show is left out here.
import { turnId, wasAway } from './moments.js';
import { canonical, newLogEntries } from './saveQueue.js';
import { loadBonusCards, loadGrubCards } from './engine.js';

const SEASONS = ['Spring', 'Summer', 'Fall'];
const turnNumber = (s) => (SEASONS.indexOf(s.season) * 7 + s.day) * 10 + s.currentPlayerIndex;

// What's new since `before` that this device hasn't shown yet: { entries,
// stale }, the log entries it hasn't seen and the players whose part of the
// change it has. Null when there's nothing new. { reset: true } when the
// board stepped back or skipped ahead, so that nothing still in the air
// applies any more.
//
// `played` remembers what has been shown, across calls: when a save fails
// the board steps back, and if the action turns out to have landed after all
// the same change arrives a second time.
export function readStep(before, after, played) {
  if (wasAway(before, after)) return { reset: true };
  const last = before.actionLog[before.actionLog.length - 1];
  const tookBack = turnNumber(after) < turnNumber(before) || (last && newLogEntries(after.actionLog, before.actionLog).includes(last));
  if (tookBack) return { reset: true };

  const added = newLogEntries(before.actionLog, after.actionLog);
  // The nth time exactly this was logged. Holds still however much of other
  // people's play lands around it.
  const counts = new Map();
  const ids = new Map();
  for (const entry of after.actionLog) {
    const key = canonical(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    ids.set(entry, `log|${key}#${counts.get(key)}`);
  }
  // Ending a turn isn't logged, so it goes by the turn that begins.
  const turnKey = `turn|${turnId(after)}`;
  const newTurn = turnId(before) !== turnId(after) && !played.has(turnKey);
  const entries = added.filter((e) => !played.has(ids.get(e)));
  if (entries.length === 0 && !newTurn) return null;

  added.forEach((e) => played.add(ids.get(e)));
  played.add(turnKey);
  const stale = new Set(added.filter((e) => !entries.includes(e)).map((e) => e.playerId));
  return { entries, stale };
}

// The cards in `a` that aren't in `b`, counting copies.
function minus(a, b) {
  const left = [...b];
  return a.filter((id) => {
    const at = left.indexOf(id);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

// `showCombatRolls` is for a device with animations off: no attack scene
// will show those dice, so the small one does.
export function findSmallMoves(before, after, { entries, stale }, { showCombatRolls = false } = {}) {
  const moves = [];
  const add = (kind, details) => moves.push({ kind, ...details });
  const logged = (playerId, ...types) => entries.find((e) => e.playerId === playerId && types.includes(e.type));
  const fought = entries.some((e) => e.type === 'combatOutcome');

  // One die at a time. If an action rolled more than one, the last decided it.
  const rolls = entries.filter((e) => e.type === 'productionRoll' || e.type === 'weatherRoll' || (showCombatRolls && e.type === 'combatRoll'));
  if (rolls.length > 0) {
    const roll = rolls[rolls.length - 1];
    // A roll the player paused on, looked at and kept has been seen.
    add('die', { entry: roll, settled: !!logged(roll.playerId, 'resolveProductionReveal') && !roll.method });
  }

  const gave = entries.find((e) => e.type === 'giftFood')?.playerId;
  const claimed = new Set();

  for (const was of before.players) {
    const now = after.players.find((p) => p.id === was.id);
    const playerId = was.id;
    if (stale.has(playerId)) continue;

    if (!was.alive && now.alive) add('arrive', { playerId });
    // Coming back as a new bird resets everything; none of it changed hands.
    if (now.chickenName !== was.chickenName) continue;
    if (was.alive && now.alive && was.location !== now.location) add('walk', { playerId, from: was.location, to: now.location });

    const played = logged(playerId, 'playBonusCard', 'useGrubReward');
    if (played?.effects?.cardName) add('play', { playerId, deck: played.type === 'playBonusCard' ? 'bonus' : 'grub', name: played.effects.cardName });
    const lost = minus(was.bonusCardHand, now.bonusCardHand);
    if (played?.type === 'playBonusCard') lost.shift();
    const names = loadBonusCards();
    lost.forEach((id) => add('discard', { playerId, name: names[id]?.shorthand ?? 'Bonus' }));
    // New cards join the end of the hand; `slot` is where each one sits.
    minus(now.bonusCardHand, was.bonusCardHand).forEach((id, i, drawn) =>
      add('draw', { playerId, name: names[id]?.shorthand ?? 'Bonus', slot: now.bonusCardHand.length - drawn.length + i }),
    );

    const wasHeld = was.grubHand.map((h) => h.cardId);
    for (const cardId of minus(now.grubHand.map((h) => h.cardId), wasHeld)) {
      const side = ['inside', 'outside'].find((s) => before.grubDecks[s].faceUp?.cardId === cardId);
      if (side) claimed.add(side);
      add('claim', { playerId, side: side ?? null, name: loadGrubCards()[cardId]?.name ?? 'Grub' });
    }

    const grew = now.stage !== was.stage; // has its own scene, and resets the counters
    let food = now.food - was.food;
    let eggs = now.eggs - was.eggs;
    const meals = grew ? 0 : now.mealCounter - was.mealCounter;
    const health = grew || fought ? 0 : now.health - was.health;

    // Pair up what was paid with what it bought.
    if (food < 0 && logged(playerId, 'eat')) {
      if (!grew) add('spend', { playerId, what: 'food', amount: -food, to: 'meals' });
      food = 0;
    } else if (food < 0 && health > 0) {
      add('spend', { playerId, what: 'food', amount: -food, to: 'hearts', heals: health });
      food = 0;
    } else if (eggs < 0 && food > 0) {
      add('spend', { playerId, what: 'eggs', amount: -eggs, to: 'food', buys: food });
      food = 0;
      eggs = 0;
    } else if (meals > 0) {
      add('gain', { playerId, what: 'meals', amount: meals, from: 'place' });
    }

    if (food > 0) {
      const fromCard = logged(playerId, 'playBonusCard', 'useGrubReward');
      add('gain', { playerId, what: 'food', amount: food, from: gave && gave !== playerId ? `food:${gave}` : fromCard ? 'card' : 'place' });
    }
    if (eggs > 0) {
      const from = logged(playerId, 'productionRoll')
        ? 'die'
        : logged(playerId, 'collectBoardEgg')
          ? 'place'
          : entries.some((e) => e.type === 'playBonusCard' || e.type === 'useGrubReward')
            ? 'card'
            : 'chicken';
      add('gain', { playerId, what: 'eggs', amount: eggs, from });
    }
    if (eggs < 0 && logged(playerId, 'payEggForCard')) add('spend', { playerId, what: 'eggs', amount: -eggs, to: 'bonusDeck' });
    if (health !== 0 && !moves.some((m) => m.playerId === playerId && m.heals)) add('health', { playerId, amount: health });
  }

  for (const side of ['inside', 'outside']) {
    const was = before.grubDecks[side].faceUp;
    const now = after.grubDecks[side].faceUp;
    if (was?.cardId !== now?.cardId) {
      add('grub', { side, gone: was && !claimed.has(side) ? (loadGrubCards()[was.cardId]?.name ?? 'Grub') : null, turnsUp: !!now });
    } else if (was && !fought && now.currentHealth < was.currentHealth) {
      add('hurt', { spot: `grub:${side}`, amount: was.currentHealth - now.currentHealth });
    }
  }
  if (!fought) {
    for (const was of before.predators) {
      const now = after.predators.find((p) => p.name === was.name);
      if (now.stage === was.stage && !now.defeated && now.health < was.health) add('hurt', { spot: `foe:${was.name}`, amount: was.health - now.health });
    }
  }
  return moves;
}

// The numbers a batch of moves will add once its pieces land. Until then the
// board shows them without it (see shownCounts.js).
export function pendingGains(moves) {
  const gains = [];
  for (const m of moves) {
    if (m.kind === 'gain' && m.what !== 'meals') gains.push([m.playerId, m.what, m.amount]);
    if (m.kind === 'spend' && m.buys) gains.push([m.playerId, 'food', m.buys]);
    if (m.kind === 'spend' && m.heals) gains.push([m.playerId, 'health', m.heals]);
    if (m.kind === 'health' && m.amount > 0) gains.push([m.playerId, 'health', m.amount]);
  }
  return gains;
}

// What a production roll came to: every die with whether it earned an egg,
// the bonus each one got, and the eggs in all. Entries from games already in
// progress may only have the first die, and then `gained` is all that's known.
export function productionResult(entry) {
  const bonus = entry.bonus ?? 0;
  const dice = entry.rolls
    ? entry.rolls.map((roll) => ({ roll, hit: roll + bonus >= entry.threshold }))
    : [{ roll: entry.roll, hit: entry.gained }];
  return { dice, bonus, eggs: entry.gained ? (entry.eggsGained ?? entry.eggAmount) : 0 };
}

// The die's caption, before and after it lands.
export function dieCaption(entry) {
  if (entry.type === 'productionRoll') {
    const { dice, bonus, eggs } = productionResult(entry);
    const plus = bonus ? ` (+${bonus} bonus)` : '';
    const waiting = `Egg on ${dice.length > 1 ? 'each ' : ''}${entry.threshold}+${plus}`;
    const result = (eggs > 1 ? `${eggs} eggs!` : eggs === 1 ? 'An egg!' : 'No egg') + plus;
    return { title: 'Production', waiting, result, good: entry.gained };
  }
  if (entry.type === 'weatherRoll') {
    return { title: entry.cardName, waiting: '…', result: entry.triggered ? entry.effectText : 'No effect', good: false };
  }
  const title = entry.kind === 'fogDodge' ? 'Fog' : entry.kind === 'evasion' ? 'Evasion' : entry.targetName;
  return { title, waiting: '…', result: '', good: entry.triggered };
}
