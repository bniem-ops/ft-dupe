// Fox's Staff (Chicksune's Loot): "Roll for Predator effect twice. Pick the
// best one for you." Which roll is best depends on health, food and other
// loot, so the player chooses. An attack is worked through once with each
// die, on the same random draws. If both come to the same thing it simply
// happens; if not, the game waits in GameState.pendingRollPick.
import { CombatOutcomeLogEntry, CombatRollLogEntry, GameState, PendingRollPick, RNG } from './types.js';

type Perform = (state: GameState) => GameState;

// Plays back `draws`, adding to them from `rng` once they run out.
function playback(draws: number[], rng: RNG): RNG {
  let next = 0;
  return () => {
    if (next === draws.length) draws.push(rng());
    return draws[next++];
  };
}

function performWith(state: GameState, perform: Perform, draws: number[], staffPick?: { index: 0 | 1; chosen: boolean }): GameState {
  const config = { ...state.config, rng: playback(draws, state.config.rng), ...(staffPick && { staffPick }) };
  return { ...perform({ ...state, config }), config: state.config };
}

function result(before: GameState, after: GameState): { roll: CombatRollLogEntry; outcome: CombatOutcomeLogEntry } | null {
  const added = after.actionLog.slice(before.actionLog.length);
  const at = added.findIndex((e) => e.type === 'combatRoll' && e.dice?.length === 2);
  if (at === -1) return null;
  const outcome = added.slice(at).find((e) => e.type === 'combatOutcome') as CombatOutcomeLogEntry;
  return { roll: added[at] as CombatRollLogEntry, outcome };
}

const board = ({ config, actionLog, ...rest }: GameState) => JSON.stringify(rest);

export function attackOrAskForPick(state: GameState, action: PendingRollPick['action'], perform: Perform): GameState {
  const draws: number[] = [];
  const usual = performWith(state, perform, draws); // keeps the lower die
  const seen = result(state, usual);
  if (!seen) return usual;
  const tries = ([0, 1] as const).map((index) => performWith(state, perform, draws, { index, chosen: false }));
  if (board(tries[0]) === board(tries[1])) return usual;
  const pendingRollPick: PendingRollPick = {
    playerId: seen.roll.playerId,
    action,
    draws,
    predatorName: seen.roll.targetName,
    effectText: seen.roll.effectText,
    options: tries.map((after, i) => {
      const { damageDealt, damageTaken, defeated } = result(state, after)!.outcome;
      return { die: seen.roll.dice![i], damageDealt, damageTaken, defeated };
    }),
  };
  return { ...state, pendingRollPick };
}

export function finishPickedAttack(state: GameState, playerId: string, index: 0 | 1, perform: Perform): GameState {
  const pending = state.pendingRollPick;
  if (!pending) throw new Error('There is no roll to pick');
  if (pending.playerId !== playerId) throw new Error(`Only ${pending.playerId} can pick this roll`);
  return performWith({ ...state, pendingRollPick: null }, perform, [...pending.draws], { index, chosen: true });
}

// Nothing else may happen in the middle of an attack.
export function assertNoRollPick(state: GameState): void {
  if (state.pendingRollPick) throw new Error(`${state.pendingRollPick.playerId} is picking a roll`);
}
