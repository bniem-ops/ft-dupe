// The 29 "executable now" predator stage effects + 3 passive/permanent
// Loot Drops (docs/rules-audit.md). Gas Mask (Professor Moltiarty's Loot)
// is the one single-use, player-activated Loot Drop among these — its
// grant already works (phase 4's lootDrops tracking); activating it is
// deferred to phase 7's held-effect-playing mechanism.
import { PlayerState, Stage, rollDie, CombatContext, CombatRollLogItem, RNG, RolledDie, CombatStageResult } from '../types.js';
import { loadGrubCards, parseIntField } from '../data.js';
import { activeWeatherName } from './weather.js';
import { applyRollIntercept, nearbyAuraPredatorRollPenalty } from './chickens.js';
import { PredatorEffect, PredatorLoot } from './types.js';

// Sheriff of Rottingham's 3 stage effects all key off a face-up Grub's
// *printed* max health (the card's own `health` field), not its current
// battle-worn health — "an empty deck adds 1" per its confirmed S3 text.
function grubMaxHealth(faceUp: { cardId: number } | null): number {
  if (!faceUp) return 1;
  return parseIntField(loadGrubCards()[faceUp.cardId]?.health ?? null, 0);
}

// A die the other side rolls, with everything that lowers it taken off.
// Reroll, adjust and set-the-roll cards (pendingRollIntercept) act on it too,
// unless `intercepts` is off.
export function rollAgainstPlayer(ctx: CombatContext, rng: RNG, reductions: { label: string; amount: number }[], intercepts = true): RolledDie {
  const attacker = ctx.state.players.find((p) => p.id === ctx.attackerId)!;
  const intercept = intercepts ? attacker.pendingRollIntercept : null;
  let rolled = rollDie(rng);
  if (intercept?.mode === 'reroll') rolled = rollDie(rng);
  if (intercept?.mode === 'forceValue' && intercept.value != null) return { rolled: intercept.value, changes: [], roll: intercept.value };
  const changes = reductions.filter((r) => r.amount > 0).map((r) => ({ label: r.label, amount: -r.amount }));
  let roll = Math.max(1, changes.reduce((sum, c) => sum + c.amount, rolled));
  if (intercept?.mode === 'adjustBy') {
    roll = applyRollIntercept(attacker, roll, rng).roll;
    changes.push({ label: 'Strategem', amount: intercept.value ?? 0 });
  }
  return { rolled, changes, roll };
}

// Every Predator effect roll goes through here, so that Battle Cry, "-2 to a
// Predator's roll" and Fox's Staff work on all of them alike. Cards that act
// on a single die act on the first of the Staff's two.
export function rollPredatorDie(ctx: CombatContext, rng: RNG): Pick<CombatRollLogItem, 'roll' | 'dice' | 'kept' | 'picked'> {
  const attacker = ctx.state.players.find((p) => p.id === ctx.attackerId)!;
  const predator = ctx.state.predators.find((p) => p.name === ctx.targetId)!;
  const reductions = [
    { label: 'Battle Cry', amount: nearbyAuraPredatorRollPenalty(ctx.state, predator.location) },
    { label: 'Bonus Card', amount: attacker.pendingPredatorRollReduction },
  ];
  const first = rollAgainstPlayer(ctx, rng, reductions);
  if (!attacker.lootDrops.some((name) => PREDATOR_LOOT[name]?.rerollPredatorEffectKeepBest)) {
    return first.changes.length > 0 ? { roll: first.roll, dice: [first] } : { roll: first.roll };
  }
  const dice = [first, rollAgainstPlayer(ctx, rng, reductions, false)];
  const pick = ctx.state.config.staffPick;
  const kept = pick?.index ?? (dice[1].roll < dice[0].roll ? 1 : 0);
  return { roll: dice[kept].roll, dice, kept, ...(pick?.chosen && { picked: true }) };
}

function coopellaRoll(ctx: CombatContext, rng: RNG): CombatStageResult {
  const { roll, ...how } = rollPredatorDie(ctx, rng);
  const rollLog: CombatStageResult['rollLog'] = [{ kind: 'predatorEffect', roll, ...how, triggered: roll >= 4, effectText: null }];
  if (roll === 4) return { forcesExtraActionTokenUnavailable: true, rollLog };
  if (roll >= 5) return { forcesWeatherRedraw: true, rollLog };
  return { rollLog };
}

export const PREDATOR_EFFECTS: Record<string, Partial<Record<Stage, PredatorEffect>>> = {
  Eggsmeralda: {
    1: { rollOutcomes: [{ min: 4, max: 6, selfHeal: 1 }] },
    // S2/S3's "take from every player" branch reaches beyond the
    // attacker, so these use `custom` rather than the single-target
    // rollOutcomes shape (same reasoning as Shere Corn's splash damage).
    2: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const rollLog: CombatStageResult['rollLog'] = [{ kind: 'predatorEffect', roll, ...how, triggered: roll > 2, effectText: null }];
        if (roll <= 2) return { rollLog };
        if (roll <= 4) return { attackerEggDelta: -1, rollLog };
        return { takesEggsFromEveryone: 1, rollLog };
      },
    },
    3: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const rollLog: CombatStageResult['rollLog'] = [{ kind: 'predatorEffect', roll, ...how, triggered: roll > 2, effectText: null }];
        if (roll <= 2) return { rollLog };
        if (roll <= 4) return { attackerEggDelta: -2, rollLog };
        return { takesEggsFromEveryone: 2, rollLog };
      },
    },
  },
  'Sal Moe Nella': {
    1: { rollOutcomes: [{ min: 4, max: 6, attackerStatus: ['cannotEat'] }] },
    2: {
      rollOutcomes: [
        { min: 3, max: 4, attackerStatus: ['cannotEat'] },
        { min: 5, max: 6, attackerStatus: ['cannotHeal'] },
      ],
    },
    3: {
      rollOutcomes: [
        { min: 1, max: 3, attackerStatus: ['cannotEat'] },
        { min: 4, max: 6, attackerStatus: ['cannotHeal'] },
      ],
    },
  },
  'Professor Moltiarty': {
    1: { alwaysStatus: ['skipProduction'] },
    2: { rollOutcomes: [{ min: 4, max: 6, attackerStatus: ['cannotParticipateInEggExchange'] }] },
    3: { alwaysStatus: ['cannotParticipateInEggExchange'] },
  },
  'Hens Gruber': {
    1: {
      rollOutcomes: [
        { min: 3, max: 4, attackerFoodLoss: 1 },
        { min: 5, max: 6, attackerFoodLoss: 2 },
      ],
    },
    2: {
      rollOutcomes: [
        { min: 1, max: 2, attackerFoodLoss: 1 },
        { min: 3, max: 4, attackerFoodLoss: 2 },
        { min: 5, max: 6, attackerFoodLoss: 3 },
      ],
    },
    3: {
      rollOutcomes: [
        { min: 1, max: 1, attackerFoodLoss: 1 },
        { min: 2, max: 4, attackerFoodLoss: 2 },
        { min: 5, max: 6, attackerFoodLoss: 3 },
      ],
    },
  },
  Chicksune: {
    1: { immuneToBonusCardEffects: true },
    2: {
      rollOutcomes: [
        { min: 5, max: 5, selfHeal: 1 },
        { min: 6, max: 6, selfHeal: 2 },
      ],
    },
    3: {
      rollOutcomes: [
        { min: 4, max: 4, selfHeal: 1 },
        { min: 5, max: 5, selfHeal: 2 },
        { min: 6, max: 6, selfHeal: 3 },
      ],
    },
  },
  'Shere Corn': {
    // "All nearby players take N splash damage" — hits everyone at the
    // Predator's location (the attacker included), on top of the normal
    // return attack, so it uses the `custom` escape hatch rather than the
    // single-target rollOutcomes shape.
    1: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const triggered = roll >= 4;
        return { ...(triggered ? { splashDamage: 1 } : {}), rollLog: [{ kind: 'predatorEffect', roll, ...how, triggered, effectText: null }] };
      },
    },
    2: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const rollLog: CombatStageResult['rollLog'] = [{ kind: 'predatorEffect', roll, ...how, triggered: true, effectText: null }];
        if (roll <= 2) return { splashDamage: 1, rollLog };
        if (roll <= 5) return { splashDamage: 2, rollLog };
        return { splashDamage: 3, rollLog };
      },
    },
    3: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const rollLog: CombatStageResult['rollLog'] = [{ kind: 'predatorEffect', roll, ...how, triggered: true, effectText: null }];
        if (roll === 1) return { splashDamage: 1, rollLog };
        if (roll <= 4) return { splashDamage: 2, rollLog };
        return { splashDamage: 3, rollLog };
      },
    },
  },
  'Weasma and Clawnk': {
    // "Roll before attack... Move out of this location (deal and take no
    // DMG, keep food, pick your destination)" — voids the combat instance
    // entirely (dodged + predatorDodges) and flags whoever's forced out
    // (PlayerState.pendingForcedRelocation), leaving their location
    // unchanged. "Pick your destination" is their own choice — a
    // synchronous resolver can't pause mid-combat to ask, so it's resolved
    // afterward via actions.ts's completeForcedRelocation.
    1: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const triggered = roll >= 4;
        return {
          ...(triggered ? { dodged: true, predatorDodges: true, forcedRelocation: { playerId: ctx.attackerId } } : {}),
          rollLog: [{ kind: 'predatorEffect', roll, ...how, triggered, effectText: null }],
        };
      },
    },
    2: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        const triggered = roll >= 3;
        return {
          ...(triggered ? { dodged: true, predatorDodges: true, forcedRelocation: { playerId: ctx.attackerId } } : {}),
          rollLog: [{ kind: 'predatorEffect', roll, ...how, triggered, effectText: null }],
        };
      },
    },
    3: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        // Someone always moves (either the attacker or a random teammate)
        // — this roll only decides who, so it always counts as triggered.
        const rollLog: CombatStageResult['rollLog'] = [{ kind: 'predatorEffect', roll, ...how, triggered: true, effectText: null }];
        if (roll > 3) return { dodged: true, predatorDodges: true, forcedRelocation: { playerId: ctx.attackerId }, rollLog };
        // "A teammate moves out" — a random other alive player at this
        // location, if any; falls back to the attacker if they're alone.
        const attacker = ctx.state.players.find((p) => p.id === ctx.attackerId)!;
        const teammates = ctx.state.players.filter((p) => p.alive && p.id !== attacker.id && p.location === attacker.location);
        const mover = teammates.length > 0 ? teammates[Math.floor(rng() * teammates.length)] : attacker;
        return { dodged: true, predatorDodges: true, forcedRelocation: { playerId: mover.id }, rollLog };
      },
    },
  },
  Cleopoultra: {
    1: { rollOutcomes: [{ min: 5, max: 6, predatorDodges: true, returnAttackOverride: 1 }] },
    2: { rollOutcomes: [{ min: 5, max: 6, predatorDodges: true, returnAttackOverride: 1 }] },
    3: { rollOutcomes: [{ min: 4, max: 6, predatorDodges: true, returnAttackOverride: 1 }] },
  },
  'Ursula Bone': {
    1: { rollOutcomes: [{ min: 4, max: 6, returnAttackBonus: 1 }] },
    2: {
      rollOutcomes: [
        { min: 2, max: 5, returnAttackBonus: 1 },
        { min: 6, max: 6, returnAttackBonus: 2 },
      ],
    },
    3: {
      rollOutcomes: [
        { min: 1, max: 2, returnAttackBonus: 1 },
        { min: 3, max: 5, returnAttackBonus: 2 },
        { min: 6, max: 6, returnAttackBonus: 3 },
      ],
    },
  },
  "Hendel's Mother": {
    1: { returnAttackIfAttackerHasNoBonusCard: 1 },
    2: { rollOutcomes: [{ min: 4, max: 6, discardCard: 'bonus' }] },
    3: {
      rollOutcomes: [
        { min: 3, max: 4, discardCard: 'bonus' },
        { min: 5, max: 6, discardCard: 'grub' },
      ],
    },
  },
  // "+N health during [weather]" — modeled as a self-heal (up to
  // maxHealth) applied every combat instance while that card is active,
  // not a permanent maxHealth change, since the base model doesn't track
  // a predator's maxHealth fluctuating with the weather elsewhere. "Can't
  // use Bonus/Grub Cards to dodge" is enforced separately, at card-play
  // time — see resolveCardEffect's dodgeNextAttack branch in actions.ts.
  'Owl Coopone': {
    // Resolved from the attacker's own weather (matters under Mudslide,
    // where different players can be experiencing different personal
    // cards at once — see abilities/weather.ts's activeWeatherName).
    1: {
      custom: (ctx) => (activeWeatherName(ctx.state, ctx.attackerId) === 'Nighttime' ? { predatorHealthDelta: 2, returnAttackDelta: 1 } : {}),
    },
    2: { custom: (ctx) => (activeWeatherName(ctx.state, ctx.attackerId) === 'Sunny' ? { predatorHealthDelta: 3 } : {}) },
    3: { custom: (ctx) => (activeWeatherName(ctx.state, ctx.attackerId) === 'Snow' ? { predatorHealthDelta: 4 } : {}) },
  },
  'Chew Bawka': {
    // Dynamic return-attack scaling — each stage counts a different live
    // player population, so these use the `custom` escape hatch rather
    // than a fixed roll table.
    1: { custom: (ctx) => ({ returnAttackDelta: ctx.state.players.filter((p) => p.alive && p.location === 'Coop').length }) }, // +1 per chicken in the Coop
    2: {
      custom: (ctx) => {
        const attacker = ctx.state.players.find((p) => p.id === ctx.attackerId)!;
        const teammatesHere = ctx.state.players.filter((p) => p.alive && p.id !== attacker.id && p.location === attacker.location).length;
        return { returnAttackDelta: teammatesHere }; // +1 per teammate in this location
      },
    },
    3: {
      custom: (ctx) => {
        const predator = ctx.state.predators.find((p) => p.name === 'Chew Bawka')!;
        const elsewhere = ctx.state.players.filter((p) => p.alive && p.location !== 'Coop' && p.location !== predator.location).length;
        return { returnAttackDelta: elsewhere }; // +1 per chicken in every other Outside location
      },
    },
  },
  // "4: Exhaust Extra Action Token. 5-6: Draw new Weather Card (redraw on
  // Fair/Sunny/Snow)" — identical shape at every stage; which positive
  // card to avoid on redraw depends on the current season, not the stage,
  // so that's resolved centrally by whoever consumes forcesWeatherRedraw
  // (combat.ts), not duplicated per stage here.
  Coopella: {
    1: { custom: coopellaRoll },
    2: { custom: coopellaRoll },
    3: { custom: coopellaRoll },
  },
  'Sheriff of Rottingham': {
    1: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        return {
          returnAttackOverride: grubMaxHealth(ctx.state.grubDecks[roll <= 3 ? 'inside' : 'outside'].faceUp),
          rollLog: [{ kind: 'predatorEffect', roll, ...how, triggered: true, effectText: null }],
        };
      },
    },
    2: {
      custom: (ctx, rng) => {
        const { roll, ...how } = rollPredatorDie(ctx, rng);
        return {
          returnAttackDelta: grubMaxHealth(ctx.state.grubDecks[roll <= 3 ? 'inside' : 'outside'].faceUp),
          rollLog: [{ kind: 'predatorEffect', roll, ...how, triggered: true, effectText: null }],
        };
      },
    },
    3: {
      custom: (ctx) => ({
        returnAttackOverride: grubMaxHealth(ctx.state.grubDecks.inside.faceUp) + grubMaxHealth(ctx.state.grubDecks.outside.faceUp),
      }),
    },
  },
  'Gravekeeper Fowl': {
    1: { preventsAttackOnMoveIn: true, onDefeatRevive: { threshold: 5, health: 1 } },
    2: { preventsAttackOnMoveIn: true, onDefeatRevive: { threshold: 5, health: 2 } },
    3: { onDefeatRevive: { threshold: 5, health: 3 } },
  },
  Layonardo: {
    1: {
      rollOutcomes: [
        { min: 1, max: 3, cannotLeaveLocation: true },
        { min: 4, max: 6, attackerTakesFixedDamage: 1 },
      ],
    },
    2: { rollOutcomes: [{ min: 3, max: 6, cannotLeaveLocation: true }] },
    3: { rollOutcomes: [{ min: 3, max: 6, cannotLeaveLocation: true }] },
  },
};

// Every Loot Drop printed "(multi-use)" can be used this many times per game.
const MULTI_USE_LIMIT = 3;

export const PREDATOR_LOOT: Record<string, PredatorLoot> = {
  'Hens Gruber': { returnAttackReduction: 1, maxUses: MULTI_USE_LIMIT }, // Bandit Mask (passive; an attack it softens spends a use)
  'Shere Corn': { permanentMaxHealthBonus: 1 }, // Signature Cloak
  'Ursula Bone': { permanentAttackBonus: 1 }, // Brass Knuckles
  Eggsmeralda: { stash: { resource: 'egg', startingAmount: 3 } }, // Egg Stash
  'Sal Moe Nella': { stash: { resource: 'food', startingAmount: 3 } }, // Food Stash
  Cleopoultra: { chargedRangedAttack: { charges: 3, damagePerCharge: 1 } }, // Arrow Pack
  'Professor Moltiarty': { activatableAttackReduction: { amount: 1 } }, // Gas Mask
  'Owl Coopone': { neverMissesAttacks: true }, // Monocle
  Chicksune: { rerollPredatorEffectKeepBest: true }, // Fox's Staff
  Coopella: { everyoneAtLocationRefreshExtraAction: true, maxUses: MULTI_USE_LIMIT }, // Chamberstick
  "Hendel's Mother": { freeDrawBonusCardForSelfOrTeammate: true, maxUses: MULTI_USE_LIMIT }, // Cave Hoard
  'Chew Bawka': { healEveryoneAtLocation: 1, maxUses: MULTI_USE_LIMIT }, // Healing Poultice
  'Weasma and Clawnk': { freeMoveForSelfOrNearby: true, maxUses: MULTI_USE_LIMIT }, // Secret Tunnels
  'Sheriff of Rottingham': { dungeonKeys: true }, // Dungeon Keys
  'Gravekeeper Fowl': { selfRevive: true }, // Gravekeeper's Light
  Layonardo: { grantsWeatherImmunityForTurn: true, maxUses: MULTI_USE_LIMIT }, // Portable House
};

// Uses left on a held Loot Drop. A multi-use card with no counter is
// untouched: it was won or dealt in a game saved before the limit.
export function lootUsesLeft(player: Pick<PlayerState, 'lootDrops' | 'lootCharges'>, predatorName: string): number {
  if (!player.lootDrops.includes(predatorName)) return 0;
  return player.lootCharges?.[predatorName] ?? PREDATOR_LOOT[predatorName]?.maxUses ?? 0;
}

export function spendLootUse(player: PlayerState, predatorName: string): PlayerState {
  const left = lootUsesLeft(player, predatorName);
  if (left < 1) throw new Error(`${predatorName}'s Loot Drop has no uses left`);
  return { ...player, lootCharges: { ...player.lootCharges, [predatorName]: left - 1 } };
}

// What held Loot adds to a chicken's printed stats, for whenever those are
// read afresh: on level up and on coming back from the dead.
export function lootStatBonus(player: Pick<PlayerState, 'lootDrops'>): { attack: number; maxHealth: number } {
  return {
    attack: player.lootDrops.reduce((sum, name) => sum + (PREDATOR_LOOT[name]?.permanentAttackBonus ?? 0), 0),
    maxHealth: player.lootDrops.reduce((sum, name) => sum + (PREDATOR_LOOT[name]?.permanentMaxHealthBonus ?? 0), 0),
  };
}

// Hands a player a Loot Drop, ready to use, whether won from a Predator or
// dealt at setup (difficulty 1). A second copy of a card adds its uses to
// what's left of the first.
export function grantLootDrop(player: PlayerState, predatorName: string): PlayerState {
  const loot = PREDATOR_LOOT[predatorName];
  const attackBonus = loot?.permanentAttackBonus ?? 0;
  const healthBonus = loot?.permanentMaxHealthBonus ?? 0;
  const singleUse = loot?.activatableAttackReduction || loot?.dungeonKeys || loot?.selfRevive;
  const uses = loot?.stash?.startingAmount ?? loot?.chargedRangedAttack?.charges ?? loot?.maxUses ?? (singleUse ? 1 : 0);
  return {
    ...player,
    lootDrops: [...player.lootDrops, predatorName],
    attackStrength: player.attackStrength + attackBonus,
    maxHealth: player.maxHealth + healthBonus,
    health: player.health + healthBonus,
    lootCharges: uses ? { ...player.lootCharges, [predatorName]: lootUsesLeft(player, predatorName) + uses } : player.lootCharges,
  };
}
