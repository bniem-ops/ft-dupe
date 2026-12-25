// Who the end of the day waits for. Pure: no DOM, no Firestore.
import { activeWeatherEffect, activeWeatherName, isImmuneToWeather, isLastDayOfPhase } from './engine.js';

// The Egg Exchange happens as days 2, 5 and 7 end, except on the last day of
// Fall: the game is over before it would.
export function exchangeToday(state) {
  return isLastDayOfPhase(state.day) && !(state.season === 'Fall' && state.day === 7);
}

// Whether today's weather passes this player by.
export function isSheltered(state, player, playerId) {
  const weather = activeWeatherEffect(state, playerId);
  return (
    isImmuneToWeather(player.chickenName, player.stage, activeWeatherName(state, playerId) ?? '', weather?.positive ?? false) ||
    player.pendingWeatherImmuneUntilNextTurn ||
    player.permanentWeatherImmuneUntilNextCard
  );
}

// Why a player has nothing to choose in the exchange: 'predator', 'rain',
// 'noEggs', or null when the choice is theirs.
export function exchangeBlock(state, player) {
  if (player.statusEffectsUntilNextEggExchange.includes('cannotParticipateInEggExchange')) return 'predator';
  if (activeWeatherEffect(state)?.skipNextEggExchange && !isSheltered(state, player)) return 'rain';
  return player.eggs === 0 ? 'noEggs' : null;
}

// The players whose choice the day still needs. `chosen` is the shared
// { playerId: amount } map. Not `deciderId`, whose own choice comes with
// confirming the day, and not anyone in `skipped`.
export function stillChoosing(state, chosen, deciderId, skipped = []) {
  if (!exchangeToday(state)) return [];
  return state.players.filter(
    (p) => p.alive && p.id !== deciderId && !skipped.includes(p.id) && chosen[p.id] === undefined && !exchangeBlock(state, p),
  );
}
