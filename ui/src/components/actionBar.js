import { html } from 'htm/preact';
import { Campfire } from './campfire.js';
import { Icon } from './icons.js';
import { useState } from 'preact/hooks';
import {
  activeWeatherEffect,
  activeWeatherName,
  heldUpgrades,
  isImmuneToWeather,
  getOwnAndBorrowedAbilities,
  maxAttackStrengthFor,
  attackCostFor,
  loadGrubCards,
} from '../engine.js';
import { cannotBecause, mostToEat, mostToHeal, sideOf } from '../rules.js';

// Left rail redesign (design 7a / 6b): one dark plate per action, color only
// in the icon and the trailing legality tag. `where` is the actual location
// rule from core_rules.md's action table — NOT the handoff doc's own table,
// which has Eat/Heal/Attack wrong (it lists them ANY/ANY/OUT; the rules are
// OUT/IN/ANY respectively). Ink colors are exactly the handoff's, since
// those aren't a rules question — only which location-word gets attached is.
const ACTION_META = {
  forage: { icon: 'forage', where: 'OUT', ink: 'var(--gs-ink-forage)' },
  eat: { icon: 'eat', where: 'OUT', ink: 'var(--gs-ink-eat)' },
  layEgg: { icon: 'layEgg', where: 'IN', ink: 'var(--gs-ink-layegg)' },
  brood: { icon: 'brood', where: 'IN', ink: 'var(--gs-ink-brood)' },
  heal: { icon: 'heal', where: 'IN', ink: 'var(--gs-ink-heal)' },
  move: { icon: 'move', where: 'ANY', ink: 'var(--gs-ink-move)' },
  drawCard: { icon: 'drawCard', where: 'ANY', ink: 'var(--gs-ink-draw)' },
  attack: { icon: 'claws', where: 'ANY', ink: 'var(--gs-ink-attack)' },
};

// `why` is the reason it can't be used right now. The button stays
// clickable then, so that pressing it can say so.
function ActionTile({ meta, label, why, wide, onClick, onRefuse }) {
  return html`
    <button type="button" class=${`rail-action-btn ${wide ? 'is-wide' : ''}`} aria-disabled=${!!why} title=${why ?? undefined} onClick=${why ? () => onRefuse(why) : onClick}>
      <span class="rail-action-icon" style=${{ color: meta.ink }}><${Icon} name=${meta.icon} size=${18} /></span>
      <span class="rail-action-label">${label}</span>
      <span class="rail-action-tag" style=${{ color: meta.ink }}>${meta.where}</span>
    </button>
  `;
}

// A row of clickable number boxes (1..max) instead of a native
// <input type="number">'s tiny spinner arrows — same pattern
// TargetDossier already uses for Attack Strength, reused here for Eat/Heal
// amounts, which cover an even smaller range (playtest feedback,
// 2026-09-06 "tiny arrow clicks... feels distracting").
export function AmountPicker({ min, max, value, onChange }) {
  const options = Array.from({ length: Math.max(0, max - min + 1) }, (_, i) => min + i);
  return html`
    <div class="amount-picker-row">
      ${options.map(
        (n) => html`
          <button key=${n} type="button" class=${`amount-picker-box ${n === value ? 'selected' : ''}`} aria-pressed=${n === value} onClick=${() => onChange(n)}>
            ${n}
          </button>
        `,
      )}
    </div>
  `;
}

// A row of named buttons instead of a <select> — pick a target directly
// rather than opening a dropdown then a separate confirm step. Used for
// Brood (dead players), Tag Along (other alive players), and — in the left
// rail's play prompt — teammate/enemy/location picks that used to be
// <select> dropdowns. Candidates are usually 1-3 people, which is exactly
// what this suits (playtest feedback, 2026-09-06).
export function TargetChipRow({ candidates, selected, onSelect, emptyLabel }) {
  if (candidates.length === 0) return html`<span class="target-chip-empty">${emptyLabel}</span>`;
  return html`
    <div class="target-chip-row">
      ${candidates.map(
        (c) => html`
          <button key=${c.id} type="button" class=${`target-chip ${selected === c.id ? 'selected' : ''}`} aria-pressed=${selected === c.id} onClick=${() => onSelect(c.id)}>
            ${c.label}
          </button>
        `,
      )}
    </div>
  `;
}

// Sunny/Nighttime: "once during this phase," on whichever of the player's
// turns they choose. The engine remains the source of truth
// (useWeatherActionAdjustment throws if any of this is stale/wrong).
function canAdjustForWeather(state, player) {
  const weather = activeWeatherEffect(state);
  return (
    weather?.turnStartOncePerPhase &&
    !player.weatherAdjustmentUsedThisPhase &&
    !isImmuneToWeather(player.chickenName, player.stage, activeWeatherName(state) ?? '', weather.positive ?? false) &&
    !player.pendingWeatherImmuneUntilNextTurn &&
    !player.permanentWeatherImmuneUntilNextCard
  );
}

const mayTagAlong = (player) => heldUpgrades(player).tagAlong || (player.chickenName === 'Wingston Coophill' && player.stage >= 2);

// Per-chicken/situational triggered abilities: not one of the 8 core
// actions, not a held card. The handoff doc doesn't cover these (they
// didn't exist in the prototype); grouped under their own section, styled
// like the action tiles per the call made with the user rather than guessing
// at an unspecified design. The phone uses this to know when to offer them.
export function hasSpecialAbilities(state, player) {
  const abilities = getOwnAndBorrowedAbilities(player);
  return (
    canAdjustForWeather(state, player) ||
    (player.chickenName === 'Princess Layer' && !player.extraActionTokenAvailable && player.eggs >= 1) ||
    (player.chickenName === 'Cumberbill Rockefeather' && player.stage >= 2 && player.location !== 'Coop') ||
    abilities.some((a) => a.canAdjustAnyRollForEggs) ||
    abilities.some((a) => a.canRerollAnyRollForEgg) ||
    (abilities.some((a) => a.freeWeatherRedrawRoll) && !player.freeAbilityUsedThisTurn) ||
    (abilities.some((a) => a.freeMoveAnotherPlayerForEgg) && !player.freeAbilityUsedThisTurn) ||
    (abilities.some((a) => a.canAttackDiscardedGrubs) && state.grubDecks[sideOf(player)].discard.length > 0) ||
    mayTagAlong(player)
  );
}

export function ActionBar({ state, player, dispatch, onRefuse, pendingPick, setPendingPick, myPlayerId, displayName, playerNames }) {
  const [amount, setAmount] = useState(1); // to eat or heal
  const [attackStrength, setAttackStrength] = useState(1);
  const [broodTarget, setBroodTarget] = useState('');
  const [tagAlongTarget, setTagAlongTarget] = useState('');
  const [strategemTarget, setStrategemTarget] = useState('');
  const [strategemEggs, setStrategemEggs] = useState(1);
  const [strategemDirection, setStrategemDirection] = useState('1');
  const [deusTarget, setDeusTarget] = useState('');
  const [guideTarget, setGuideTarget] = useState('');
  const [companionId, setCompanionId] = useState('');
  const [companionStrength, setCompanionStrength] = useState(1);
  const [discardIndex, setDiscardIndex] = useState('');
  const [discardStrength, setDiscardStrength] = useState(1);

  // In a remote session, only the device that claimed this seat may act
  // for them — a UX nicety, not a security boundary (the engine's own
  // assertCanAct is the real guard). myPlayerId is null in local hotseat
  // play, where anyone can act on any seat, same as before phase 8.
  const canAct = myPlayerId == null || myPlayerId === player.id;
  const label = displayName ?? player.id;
  const noActions = state.actionsRemainingThisTurn <= 0 || !canAct;
  const deadPlayers = state.players.filter((p) => !p.alive);
  const weather = activeWeatherEffect(state);
  const weatherName = activeWeatherName(state);
  const weatherAdjustmentAvailable = canAdjustForWeather(state, player);

  const pickingAttackStrength =
    (pendingPick?.type === 'attack' || pendingPick?.type === 'attackWithCompanion') && pendingPick.step === 'strength';
  // A target already at 0 health (some Grubs — Slug, Wild Grain, Four Leaf
  // Clover — start there) needs no attack strength to claim; the food-cost
  // floor of 1 only makes sense against a target that has health left.
  const targetHealth = pickingAttackStrength
    ? pendingPick.targetType === 'predator'
      ? (state.predators.find((p) => p.name === pendingPick.targetId)?.health ?? 1)
      : (state.grubDecks[pendingPick.targetId]?.faceUp?.currentHealth ?? 1)
    : 1;
  const minAttackStrength = targetHealth <= 0 ? 0 : 1;
  // Mirrors actions.ts's attack() cap exactly — weather deltas, ability
  // bonuses (Adrenaline/Bolsterer), and a "+1 to attack strength" Bonus
  // Card all raise this above the chicken's base stat, so this can't just
  // be player.attackStrength (that let the card's bonus point be
  // unreachable through this input — see actionBar.js's git history /
  // playtest-feedback.md's 2026-08-19 "+1 Strength" entry).
  const { baseCap: attackBaseCap, maxAttackStrength: attackCap } = maxAttackStrengthFor(state, player.id);
  const attackCapCost = attackCostFor(state, player.id, attackCap);
  const affordableAttackMax = attackCapCost <= player.food ? attackCap : Math.min(attackBaseCap, player.food);
  const attackStrengthMax = Math.max(minAttackStrength, affordableAttackMax);
  const attackFoodCost = attackCostFor(state, player.id, attackStrength);
  const pickingCompanion = pendingPick?.type === 'attackWithCompanion' && pendingPick.step === 'companion';

  const abilities = getOwnAndBorrowedAbilities(player);
  // Foresight (General Tso S2): Draw Card reveals 2 and lets you pick —
  // opens the ForesightPicker (app.js, keyed off pendingPick) instead of
  // dispatching drawCard directly.
  const hasForesight = abilities.some((a) => a.drawTwoKeepOne);
  const nearbyAlivePlayers = state.players.filter((p) => p.id !== player.id && p.alive && p.location === player.location);
  const otherAlivePlayers = state.players.filter((p) => p.id !== player.id && p.alive);
  // Tomb Raider only reaches the discard pile on your own side (same
  // inside/outside rule as a normal Attack; see actions.ts's own check).
  const discardSide = sideOf(player);
  const discardPile = state.grubDecks[discardSide].discard;

  function cancelPick() {
    setPendingPick(null);
  }

  const canTagAlong = mayTagAlong(player);

  const why = (key) => {
    if (!canAct) return `It isn’t your turn. ${label} is playing.`;
    if (!player.alive) return 'You’re out for now.';
    if (player.pendingForcedRelocation) return 'First pick where you land, on the board.';
    if (state.actionsRemainingThisTurn <= 0) return player.extraActionTokenAvailable ? 'You have no actions left. End your turn, or use your extra action.' : 'You have no actions left. End your turn.';
    return cannotBecause(state, player, key)?.full ?? null;
  };
  // Only worth asking how much when there's more than one answer. For a
  // chick there never is.
  function eatOrHeal(type, most) {
    if (most > 1) {
      setAmount(1);
      setPendingPick({ type, playerId: player.id });
    } else {
      setPendingPick(null);
      dispatch({ type, playerId: player.id, amount: 1 });
    }
  }
  const askingAmount = pendingPick?.type === 'eat' || pendingPick?.type === 'heal' ? pendingPick.type : null;
  const mostNow = askingAmount === 'eat' ? mostToEat(player) : mostToHeal(player);

  // The 8 actions below are color-coded by where core_rules.md's action
  // table allows them — the tag text/ink tells you where you need to be
  // (playtest feedback, 2026-08-23). The phone's version,
  // which shows only what works where you are, is in mobilePlay.js.
  return html`
    <div class="action-bar">
      <div class="actions-header">
        <span class="actions-header-label">Actions</span>
        <div class="actions-dots">
          ${Array.from({ length: state.actionsRemainingThisTurn }, (_, i) => html`<span key=${i} class="actions-dot"></span>`)}
        </div>
        <span class="actions-left-text">${state.actionsRemainingThisTurn} left</span>
        <span class="rail-location"><${Icon} name="pin" size=${15} />${player.location}</span>
      </div>

      ${!canAct && html`<div class="turn-status"><span class="ref-text">It's ${label}'s turn.</span></div>`}

      ${askingAmount &&
      html`
        <div class="pending-hint">
          <span class="pending-hint-ask">${askingAmount === 'eat' ? 'Eat how much?' : 'Heal how many hearts?'}<i>1 food each</i></span>
          <${AmountPicker} min=${1} max=${Math.max(1, mostNow)} value=${amount} onChange=${setAmount} />
          <button
            type="button"
            disabled=${!canAct || amount > mostNow}
            onClick=${() => {
              dispatch({ type: askingAmount, playerId: player.id, amount });
              setPendingPick(null);
            }}
          >
            ${askingAmount === 'eat' ? `Eat ${amount}` : `Heal ${amount}`}
          </button>
          <button type="button" class="is-cancel" onClick=${cancelPick}>Cancel</button>
        </div>
      `}
      ${pickingCompanion &&
      html`
        <div class="pending-hint">
          Bring along (must be nearby):
          <select onChange=${(e) => setCompanionId(e.target.value)} value=${companionId}>
            <option value="">Companion…</option>
            ${nearbyAlivePlayers.map((p) => html`<option key=${p.id} value=${p.id}>${playerNames?.[p.id] ?? p.id}</option>`)}
          </select>
          <button
            type="button"
            disabled=${!canAct || !companionId}
            onClick=${() => setPendingPick({ ...pendingPick, step: 'target', companionId })}
          >
            Next: pick target
          </button>
          <button type="button" class="is-cancel" onClick=${cancelPick}>Cancel</button>
        </div>
      `}
      ${pickingAttackStrength &&
      html`
        <div class="pending-hint">
          ${pendingPick.type === 'attackWithCompanion' ? 'Your attack strength:' : 'Attack strength:'}
          <input
            type="number"
            min=${minAttackStrength}
            max=${attackStrengthMax}
            value=${attackStrength}
            onInput=${(e) => setAttackStrength(Number(e.target.value))}
          />
          (costs ${attackFoodCost} food${attackStrength > attackBaseCap ? ' — bonus point free' : ''})
          ${pendingPick.type === 'attackWithCompanion' &&
          html`
            ${playerNames?.[pendingPick.companionId] ?? pendingPick.companionId}'s attack strength:
            <input
              type="number"
              min="1"
              max=${state.players.find((p) => p.id === pendingPick.companionId)?.food ?? 1}
              value=${companionStrength}
              onInput=${(e) => setCompanionStrength(Number(e.target.value))}
            />
          `}
          <button
            type="button"
            disabled=${!canAct}
            onClick=${() => {
              if (pendingPick.type === 'attackWithCompanion') {
                dispatch({
                  type: 'attackWithCompanion',
                  playerId: pendingPick.playerId,
                  companionId: pendingPick.companionId,
                  targetType: pendingPick.targetType,
                  targetId: pendingPick.targetId,
                  primaryStrength: attackStrength,
                  companionStrength,
                });
              } else {
                dispatch({
                  type: 'attack',
                  playerId: pendingPick.playerId,
                  targetType: pendingPick.targetType,
                  targetId: pendingPick.targetId,
                  attackStrength,
                });
              }
              setPendingPick(null);
            }}
          >
            Confirm Attack
          </button>
          <button type="button" class="is-cancel" onClick=${cancelPick}>Cancel</button>
        </div>
      `}

      <div class="actions-grid rail-tile-grid">
        <${ActionTile} meta=${ACTION_META.forage} label="Forage" why=${why('forage')} onRefuse=${onRefuse} onClick=${() => dispatch({ type: 'forage', playerId: player.id })} />
        <${ActionTile} meta=${ACTION_META.eat} label="Eat" why=${why('eat')} onRefuse=${onRefuse} onClick=${() => eatOrHeal('eat', mostToEat(player))} />
        <${ActionTile} meta=${ACTION_META.layEgg} label="Lay Egg" why=${why('layEgg')} onRefuse=${onRefuse} onClick=${() => dispatch({ type: 'layEgg', playerId: player.id })} />
        <${ActionTile} meta=${ACTION_META.brood} label="Brood" why=${why('brood')} onRefuse=${onRefuse} onClick=${() => setPendingPick({ type: 'broodPick', playerId: player.id })} />
        <${ActionTile} meta=${ACTION_META.heal} label="Heal" why=${why('heal')} onRefuse=${onRefuse} onClick=${() => eatOrHeal('heal', mostToHeal(player))} />
        <${ActionTile} meta=${ACTION_META.move} label="Move" why=${why('move')} onRefuse=${onRefuse} onClick=${() => setPendingPick({ type: 'move', playerId: player.id })} />
        <${ActionTile}
          meta=${ACTION_META.drawCard}
          label="Draw Card"
          why=${why('drawCard')}
          onRefuse=${onRefuse}
          onClick=${() =>
            hasForesight
              ? setPendingPick({ type: 'drawTwoKeepOne', playerId: player.id })
              : dispatch({ type: 'drawCard', playerId: player.id })}
        />
        <${ActionTile} meta=${ACTION_META.attack} label="Attack" why=${why('attack')} onRefuse=${onRefuse} onClick=${() => setPendingPick({ type: 'attack', step: 'target', playerId: player.id })} />
        ${abilities.some((a) => a.joinsAttackAsSecond) &&
        html`<${ActionTile}
          meta=${ACTION_META.attack}
          label="Attack w/ Companion"
          wide
          why=${why('attack') ?? (nearbyAlivePlayers.length === 0 ? 'No one is here to bring along.' : null)}
          onRefuse=${onRefuse}
          onClick=${() => setPendingPick({ type: 'attackWithCompanion', step: 'companion', playerId: player.id })}
        />`}
      </div>

      ${pendingPick?.type === 'broodPick' &&
      html`
        <div class="pending-hint">
          Revive who?
          <${TargetChipRow}
            candidates=${deadPlayers.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))}
            selected=${broodTarget}
            onSelect=${setBroodTarget}
            emptyLabel="No dead players"
          />
          <button
            type="button"
            disabled=${!canAct || !broodTarget}
            onClick=${() => {
              dispatch({ type: 'brood', playerId: player.id, targetPlayerId: broodTarget });
              setBroodTarget('');
              setPendingPick(null);
            }}
          >
            Confirm Brood
          </button>
          <button type="button" class="is-cancel" onClick=${() => { setBroodTarget(''); cancelPick(); }}>Cancel</button>
        </div>
      `}

      ${canAct &&
      hasSpecialAbilities(state, player) &&
      html`
        <div class="rail-section-head">
          <span class="rail-section-label">Special</span>
          <span class="rail-section-rule"></span>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px">
          ${weatherAdjustmentAvailable &&
          html`<button type="button" class="rail-action-btn" onClick=${() => dispatch({ type: 'useWeatherActionAdjustment', playerId: player.id })}>
            <span class="rail-action-icon"><${Icon} name="sun" size=${18} /></span>
            <span>${weather.positive ? `Bonus Action (${weatherName})` : `Reduced Action (${weatherName})`}</span>
          </button>`}
          ${player.chickenName === 'Princess Layer' &&
          !player.extraActionTokenAvailable &&
          player.eggs >= 1 &&
          html`<button type="button" class="rail-action-btn" onClick=${() => dispatch({ type: 'refreshExtraActionToken', playerId: player.id })}>
            <span class="rail-action-icon"><${Campfire} lit size=${22} /></span>
            <span>Refresh Token (1 egg — Nobility)</span>
          </button>`}
          ${player.chickenName === 'Cumberbill Rockefeather' &&
          player.stage >= 2 &&
          player.location !== 'Coop' &&
          html`<button type="button" class="rail-action-btn" onClick=${() => dispatch({ type: 'freeMoveToCoop', playerId: player.id })}>
            <span class="rail-action-icon"><${Icon} name="coop" size=${18} /></span>
            <span>Move to Coop (free — Landlord)</span>
          </button>`}

          ${abilities.some((a) => a.canAdjustAnyRollForEggs) &&
          html`<div class="action-with-amount">
            <select onChange=${(e) => setStrategemTarget(e.target.value)} value=${strategemTarget || player.id}>
              <option value=${player.id}>Myself</option>
              ${otherAlivePlayers.map((p) => html`<option key=${p.id} value=${p.id}>${playerNames?.[p.id] ?? p.id}</option>`)}
            </select>
            <input type="number" min="1" max=${Math.max(1, player.eggs)} value=${strategemEggs} onInput=${(e) => setStrategemEggs(Number(e.target.value))} />
            <select onChange=${(e) => setStrategemDirection(e.target.value)} value=${strategemDirection}>
              <option value="1">+1 per egg</option>
              <option value="-1">-1 per egg</option>
            </select>
            <button
              type="button"
              class="rail-action-btn"
              disabled=${player.eggs < 1}
              onClick=${() =>
                dispatch({
                  type: 'useStrategem',
                  playerId: player.id,
                  targetPlayerId: strategemTarget || player.id,
                  eggsToSpend: strategemEggs,
                  direction: Number(strategemDirection),
                })}
            >
              <span class="rail-action-icon"><${Icon} name="egg" size=${18} /></span>
              <span>Use Strategem</span>
            </button>
          </div>`}

          ${abilities.some((a) => a.canRerollAnyRollForEgg) &&
          html`<div class="action-with-amount">
            <select onChange=${(e) => setDeusTarget(e.target.value)} value=${deusTarget || player.id}>
              <option value=${player.id}>Myself</option>
              ${otherAlivePlayers.map((p) => html`<option key=${p.id} value=${p.id}>${playerNames?.[p.id] ?? p.id}</option>`)}
            </select>
            <button
              type="button"
              class="rail-action-btn"
              disabled=${player.eggs < 1}
              onClick=${() => dispatch({ type: 'useDeusEggsMachina', playerId: player.id, targetPlayerId: deusTarget || player.id })}
            >
              <span class="rail-action-icon"><${Icon} name="die" size=${18} /></span>
              <span>Deus Eggs Machina (1 egg, reroll)</span>
            </button>
          </div>`}

          ${abilities.some((a) => a.freeWeatherRedrawRoll) &&
          !player.freeAbilityUsedThisTurn &&
          html`<button type="button" class="rail-action-btn" onClick=${() => dispatch({ type: 'useWhereverAnyWeather', playerId: player.id })}>
            <span class="rail-action-icon"><${Icon} name="cloud" size=${18} /></span>
            <span>Roll for New Weather (free, once/turn)</span>
          </button>`}

          ${abilities.some((a) => a.freeMoveAnotherPlayerForEgg) &&
          !player.freeAbilityUsedThisTurn &&
          html`<div class="action-with-amount">
            <${TargetChipRow}
              candidates=${otherAlivePlayers.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))}
              selected=${guideTarget}
              onSelect=${setGuideTarget}
              emptyLabel="No one to move"
            />
            <button
              type="button"
              class="rail-action-btn"
              disabled=${player.eggs < 1 || !guideTarget}
              onClick=${() => {
                setPendingPick({
                  type: 'place',
                  title: `Where does ${playerNames?.[guideTarget] ?? guideTarget} go?`,
                  sub: 'Click a place. It costs 1 egg.',
                  moverId: guideTarget,
                  action: { type: 'useWildernessGuide', playerId: player.id, targetPlayerId: guideTarget },
                });
                setGuideTarget('');
              }}
            >
              <span class="rail-action-icon"><${Icon} name="compass" size=${18} /></span>
              <span>Wilderness Guide (1 egg)</span>
            </button>
          </div>`}

          ${abilities.some((a) => a.canAttackDiscardedGrubs) &&
          discardPile.length > 0 &&
          html`<div class="action-with-amount">
            <select onChange=${(e) => setDiscardIndex(e.target.value)} value=${discardIndex}>
              <option value="">Raid ${discardSide} discard…</option>
              ${discardPile.map(
                (cardId, i) => html`<option key=${i} value=${i}>${loadGrubCards()[cardId]?.name ?? 'Unnamed Grub'}</option>`,
              )}
            </select>
            <input
              type="number"
              min="1"
              max=${Math.max(1, player.food)}
              value=${discardStrength}
              onInput=${(e) => setDiscardStrength(Number(e.target.value))}
            />
            <button
              type="button"
              class="rail-action-btn"
              disabled=${noActions || discardIndex === ''}
              onClick=${() => {
                dispatch({
                  type: 'attackDiscardedGrub',
                  playerId: player.id,
                  side: discardSide,
                  discardIndex: Number(discardIndex),
                  attackStrength: discardStrength,
                });
                setDiscardIndex('');
              }}
            >
              <span class="rail-action-icon"><${Icon} name="grave" size=${18} /></span>
              <span>Raid Discard Pile (Tomb Raider)</span>
            </button>
          </div>`}

          ${canTagAlong &&
          html`<div class="action-with-amount">
            <${TargetChipRow}
              candidates=${state.players.filter((p) => p.id !== player.id && p.alive).map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))}
              selected=${tagAlongTarget}
              onSelect=${setTagAlongTarget}
              emptyLabel="No one nearby"
            />
            <button
              type="button"
              class="rail-action-btn"
              disabled=${!tagAlongTarget}
              onClick=${() => dispatch({ type: 'tagAlong', playerId: player.id, targetPlayerId: tagAlongTarget })}
            >
              <span class="rail-action-icon"><${Icon} name="flock" size=${18} /></span>
              <span>Tag Along</span>
            </button>
          </div>`}
        </div>
      `}
    </div>
  `;
}
