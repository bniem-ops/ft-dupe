// "During [weather], Predator has +N health" (Owl Coopone): extra health that
// arrives with the weather and leaves with it. Kept on the Predator itself so
// that combat, direct damage and every screen all read the same number.
import { GameState, PredatorState } from './types.js';
import { PREDATOR_EFFECTS } from './abilities/predators.js';
import { activeWeatherName } from './abilities/weather.js';

// Brings every Predator's health in line with the weather. Called wherever
// the weather, the stage or whose turn it is may have changed; calling it
// again changes nothing. Under Mudslide everyone has their own weather, so
// it goes by whoever's turn it is.
//
// Damage already dealt stays dealt when the bonus leaves. If that would take
// the Predator to 0 it is left with 1 instead: nobody struck the last blow,
// so there'd be nobody to win its Loot Drop.
export function syncWeatherHealth(state: GameState): GameState {
  const weather = activeWeatherName(state, state.turnOrder[state.currentPlayerIndex]);
  let changed = false;
  const predators = state.predators.map((p) => {
    if (p.defeated) return p;
    const rule = PREDATOR_EFFECTS[p.name]?.[p.stage]?.weatherHealthBonus;
    const bonus = rule && rule.weather === weather ? rule.amount : 0;
    const difference = bonus - (p.weatherHealthBonus ?? 0);
    if (difference === 0) return p;
    changed = true;
    return { ...p, maxHealth: p.maxHealth + difference, health: Math.max(1, p.health + difference), weatherHealthBonus: bonus };
  });
  return changed ? { ...state, predators } : state;
}

// How much a Predator was hurt between two states, leaving out health that
// only came or went with the weather.
export function predatorHealthLost(was: PredatorState, now: PredatorState): number {
  const own = (p: PredatorState) => p.health - (p.weatherHealthBonus ?? 0);
  return Math.max(0, own(was) - own(now));
}
