import { html } from 'htm/preact';
import { Icon } from './icons.js';
import { Campfire } from './campfire.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  findChicken,
  loadBonusCards,
  loadGrubCards,
  findPredator,
  BONUS_CARD_EFFECTS,
  GRUB_REWARDS,
  PREDATOR_LOOT,
  lootUsesLeft,
  heldUpgrades,
  isHeldUpgrade,
  activeWeatherName,
  seasonCardList,
} from '../engine.js';
import { HEART } from './mobileParts.js';
import { chickenImagePath, stageWord } from '../chickenArt.js';
import { useShortWindow } from '../phone.js';
import { TargetChipRow, AmountPicker } from './actionBar.js';
import { Egg } from './opening.js';
import { useShownPlayer } from '../shownCounts.js';

// Drawn, not typed: phones show ❤ as a picture that's always red, so a lost
// heart looked the same as one still there.
export function Hearts({ health, maxHealth, onArt = false, spot }) {
  return html`
    <div class=${`hearts ${onArt ? 'on-art' : ''}`} data-spot=${spot}>
      ${Array.from({ length: maxHealth }, (_, i) => html`<svg key=${i} class=${i < health ? 'heart full' : 'heart empty'} viewBox="1.5 3 21 18.5" aria-hidden="true"><path d=${HEART} /></svg>`)}
    </div>
  `;
}

// Reads what input a CardEffect needs (docs/engine-plan.md phase 7) so the
// UI doesn't hardcode per-card logic — mirrors actions.ts's own
// resolveCardEffect switch, one flag per shape actually present.
export function cardInputShape(effect) {
  if (!effect) return null;
  // "Reroll a teammate's die" / "Reroll any die" / Spotted Lanternfly, plus
  // the plain resource-gain teammate effects, can all legally target the
  // caster too (actions.ts never blocks targetPlayerId === playerId, and
  // core_rules.md: "Solo mode: you count as your own teammate" — confirmed
  // with the user this was a real UI gap, not intentional). Borrowing a
  // teammate's ability or copying a teammate's held card stay
  // teammate-only — targeting yourself for either is meaningless (you
  // already have full access to your own ability/hand).
  const targetsAnyRoll = !!(effect.rerollTargetPlayerNextRoll || effect.pickTargetPlayerNextRollOutcome);
  const targetsResourceGain = !!(effect.teammateGain || effect.teammateChoiceGain || (effect.drawBonusCards && effect.drawBonusCards.giveTeammate > 0));
  return {
    needsOption: !!(effect.choiceGain || effect.teammateChoiceGain || effect.eggOrWeatherImmune || effect.discardExtraForBonus),
    needsTeammate: !!(
      effect.teammateGain ||
      effect.teammateChoiceGain ||
      (effect.drawBonusCards && effect.drawBonusCards.giveTeammate > 0) ||
      effect.borrowsTeammateAbility ||
      effect.copiesTeammateBonusCardEffect ||
      targetsAnyRoll
    ),
    allowSelfAsTarget: targetsAnyRoll || targetsResourceGain,
    needsAmount: !!(effect.teammateGain && effect.teammateGain.maxAmount > 1) || !!effect.pickTargetPlayerNextRollOutcome,
    maxAmount: effect.pickTargetPlayerNextRollOutcome ? 6 : (effect.teammateGain?.maxAmount ?? 1),
    needsEnemy: !!(effect.enemyDamage || effect.dodgeNextAttack),
    needsExtraCardDiscard: !!effect.discardExtraForBonus,
    // Borrow a teammate's ability: pick which of their unlocked stages'
    // ability to use (capped at their actual stage — actions.ts clamps
    // the same way if this is ever stale).
    needsAbilityStage: !!effect.borrowsTeammateAbility,
    // Lucky Cricket: pick which of the chosen teammate's held Bonus Cards
    // to copy the effect of (their hand, not your own — unlike the
    // discardExtraForBonus picker below, which is always your own hand).
    needsCopiedCard: !!effect.copiesTeammateBonusCardEffect,
  };
}

// Left rail redesign's "play prompt" (design 7a): Play plus whatever
// option/target/amount pickers the card needs (cardInputShape), using the
// themed TargetChipRow / AmountPicker controls. `onPickEnemy` hands off to a
// board click, since a Predator/Grub target can't be chosen from here.
// Bonus/Grub cards only — Loot drops have
// their own bespoke pickers (StashControls etc. below) that keep their
// native inputs and are wrapped in this same shell by the caller.
function RailPlayPrompt({ title, body, effect, selfId, otherPlayers, playerNames, remainingCards, onPlay, onPickEnemy, onCancel }) {
  const shape = cardInputShape(effect);
  const [option, setOption] = useState(1);
  const [targetPlayerId, setTargetPlayerId] = useState('');
  const [amount, setAmount] = useState(1);
  const [discardExtraCardIndex, setDiscardExtraCardIndex] = useState('');
  const [abilityStage, setAbilityStage] = useState(1);
  const [copiedCardIndex, setCopiedCardIndex] = useState('');

  const targetPlayer = otherPlayers.find((p) => p.id === targetPlayerId);
  const blockedOnTeammate = shape?.needsTeammate && !targetPlayerId;
  const blockedOnDiscard = shape?.needsExtraCardDiscard && option === 2 && discardExtraCardIndex === '';
  const blockedOnCopiedCard = shape?.needsCopiedCard && copiedCardIndex === '';

  function play() {
    const params = {
      option: shape.needsOption ? option : undefined,
      targetPlayerId: shape.needsTeammate ? targetPlayerId || undefined : undefined,
      amount: shape.needsAmount ? amount : shape.needsAbilityStage ? abilityStage : undefined,
      discardExtraCardIndex: shape.needsExtraCardDiscard && option === 2
        ? Number(discardExtraCardIndex)
        : shape.needsCopiedCard && copiedCardIndex !== ''
          ? Number(copiedCardIndex)
          : undefined,
    };
    if (shape.needsEnemy) onPickEnemy(params);
    else onPlay(params);
  }

  const teammateCandidates = [
    ...(shape?.allowSelfAsTarget ? [{ id: selfId, label: 'Myself' }] : []),
    ...otherPlayers.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id })),
  ];

  return html`
    <div class="rail-play-prompt">
      <div class="rail-play-prompt-title">${title}</div>
      ${body && html`<div class="rail-play-prompt-body">${body}</div>`}
      ${!effect && html`<div class="rail-play-prompt-body">(not yet implemented)</div>`}
      ${effect &&
      html`
        ${shape.needsOption &&
        html`<${TargetChipRow}
          candidates=${[{ id: 1, label: 'Option 1' }, { id: 2, label: 'Option 2' }]}
          selected=${option}
          onSelect=${(id) => setOption(Number(id))}
        />`}
        ${shape.needsTeammate &&
        html`<${TargetChipRow}
          candidates=${teammateCandidates}
          selected=${targetPlayerId}
          onSelect=${setTargetPlayerId}
          emptyLabel="No one nearby"
        />`}
        ${shape.needsAbilityStage &&
        html`<${TargetChipRow}
          candidates=${Array.from({ length: targetPlayer?.stage ?? 1 }, (_, i) => i + 1).map((s) => ({ id: s, label: `Stage ${s}` }))}
          selected=${abilityStage}
          onSelect=${(id) => setAbilityStage(Number(id))}
          emptyLabel="Pick a teammate first"
        />`}
        ${shape.needsCopiedCard &&
        html`<${TargetChipRow}
          candidates=${(targetPlayer?.bonusCardHand ?? []).map((cardId, i) => ({ id: i, label: loadBonusCards()[cardId]?.shorthand ?? '?' }))}
          selected=${copiedCardIndex}
          onSelect=${setCopiedCardIndex}
          emptyLabel="Pick a teammate first"
        />`}
        ${shape.needsAmount &&
        html`<${AmountPicker} min=${1} max=${shape.maxAmount} value=${amount} onChange=${setAmount} />`}
        ${shape.needsExtraCardDiscard &&
        option === 2 &&
        html`<${TargetChipRow}
          candidates=${remainingCards.map((c) => ({ id: c.index, label: c.label }))}
          selected=${discardExtraCardIndex}
          onSelect=${setDiscardExtraCardIndex}
          emptyLabel="No other cards to discard"
        />`}
      `}
      <div class="rail-play-prompt-buttons">
        <button
          type="button"
          class="rail-play-prompt-confirm"
          disabled=${!!effect && (blockedOnTeammate || blockedOnDiscard || blockedOnCopiedCard)}
          onClick=${effect ? play : onCancel}
        >
          ${!effect ? 'OK' : shape.needsEnemy ? 'Play · pick target' : 'Play'}
        </button>
        <button type="button" class="rail-play-prompt-cancel" onClick=${onCancel}>Cancel</button>
      </div>
    </div>
  `;
}

// Egg Stash / Food Stash: draw down the shared pool held on the card,
// either into your own hand or a nearby player's (giftFood-style nearby
// check, enforced by the engine — this is just the picker).
function StashControls({ name, resource, remaining, otherPlayers, playerNames, onCollect }) {
  const [amount, setAmount] = useState(1);
  const [targetPlayerId, setTargetPlayerId] = useState('');

  if (remaining < 1) return html`<span class="ref-text">(stash empty)</span>`;
  return html`
    <span class="card-controls">
      <span class="ref-text">${remaining} ${resource} left</span>
      <input type="number" min="1" max=${remaining} value=${amount} onInput=${(e) => setAmount(Number(e.target.value))} />
      <select onChange=${(e) => setTargetPlayerId(e.target.value)} value=${targetPlayerId}>
        <option value="">Take for myself</option>
        ${otherPlayers.map((p) => html`<option key=${p.id} value=${p.id}>Give to ${playerNames?.[p.id] ?? p.id}</option>`)}
      </select>
      <button type="button" onClick=${() => onCollect(amount, targetPlayerId || undefined)}>Take</button>
    </span>
  `;
}

// Cave Hoard: draw a Bonus Card for yourself or a nearby teammate.
function CaveHoardControls({ otherPlayers, playerNames, onUse }) {
  const [targetPlayerId, setTargetPlayerId] = useState('');
  return html`
    <span class="card-controls">
      <select onChange=${(e) => setTargetPlayerId(e.target.value)} value=${targetPlayerId}>
        <option value="">For myself</option>
        ${otherPlayers.map((p) => html`<option key=${p.id} value=${p.id}>For ${playerNames?.[p.id] ?? p.id}</option>`)}
      </select>
      <button type="button" onClick=${() => onUse(targetPlayerId || undefined)}>Draw via Cave Hoard</button>
    </span>
  `;
}

// Secret Tunnels: free Move for yourself or a nearby player, to any location.
function SecretTunnelsControls({ myId, otherPlayers, playerNames, onPick }) {
  const [moverId, setMoverId] = useState(myId);
  return html`
    <${TargetChipRow}
      candidates=${[{ id: myId, label: 'Myself' }, ...otherPlayers.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))]}
      selected=${moverId}
      onSelect=${setMoverId}
    />
    <button type="button" onClick=${() => onPick(moverId)}>Pick the place on the board</button>
  `;
}

// Dungeon Keys: give the revived 1-health Grub to yourself or a nearby teammate.
function DungeonKeysControls({ myId, nearbyOtherPlayers, playerNames, onUse }) {
  const [targetPlayerId, setTargetPlayerId] = useState(myId);
  return html`
    <span class="card-controls">
      <select onChange=${(e) => setTargetPlayerId(e.target.value)} value=${targetPlayerId}>
        <option value=${myId}>Keep for myself</option>
        ${nearbyOtherPlayers.map((p) => html`<option key=${p.id} value=${p.id}>Give to ${playerNames?.[p.id] ?? p.id}</option>`)}
      </select>
      <button type="button" onClick=${() => onUse(targetPlayerId)}>Use Dungeon Keys</button>
    </span>
  `;
}

// Portable House: grant weather immunity for a turn, to yourself or a nearby player.
function PortableHouseControls({ myId, nearbyOtherPlayers, playerNames, onUse }) {
  const [targetPlayerId, setTargetPlayerId] = useState(myId);
  return html`
    <span class="card-controls">
      <select onChange=${(e) => setTargetPlayerId(e.target.value)} value=${targetPlayerId}>
        <option value=${myId}>For myself</option>
        ${nearbyOtherPlayers.map((p) => html`<option key=${p.id} value=${p.id}>For ${playerNames?.[p.id] ?? p.id}</option>`)}
      </select>
      <button type="button" onClick=${() => onUse(targetPlayerId)}>Use Portable House</button>
    </span>
  `;
}

// Snow's last-phase clause: an ad-hoc Egg Exchange outside the normal
// phase-boundary cadence, available only while Snow is active in phase 3.
function AdHocExchangeControls({ maxEggs, onUse }) {
  const [amount, setAmount] = useState(1);
  if (maxEggs < 1) return html`<span class="ref-text">Snow's ad-hoc Egg Exchange available (no eggs to exchange)</span>`;
  return html`
    <span class="card-controls">
      <span class="ref-text">Snow's ad-hoc Egg Exchange:</span>
      <input type="number" min="1" max=${maxEggs} value=${amount} onInput=${(e) => setAmount(Number(e.target.value))} />
      <button type="button" onClick=${() => onUse(amount)}>Exchange for food</button>
    </span>
  `;
}

// Own-board dock's meal-counter track: a single highlighted box at the
// player's current position, not a fill-up-to-here progress bar. Stage 3
// chickens have no further mealsToNext, so there's no fixed track length —
// falls back to a plain chip in that case.
function MealCounterStrip({ mealCounter, mealsToNext, spot }) {
  if (!mealsToNext) {
    return html`<div class="chip-stat" data-spot=${spot}>Meals ${mealCounter}</div>`;
  }
  return html`
    <div class="meal-counter-strip" data-spot=${spot} style=${{ gridTemplateColumns: `repeat(${mealsToNext}, 1fr)` }}>
      ${Array.from({ length: mealsToNext }, (_, i) => html`<span key=${i} class=${i + 1 === mealCounter ? 'filled' : ''}>${i + 1}</span>`)}
    </div>
  `;
}

// What a player has, as things rather than a number: eggs in a nest, food
// as bugs and mice. Past a handful the pile stops growing and the number takes over.
const STORE_SHOWS = 5;
function Store({ kind, count }) {
  return html`
    <span class=${`rail-store is-${kind}`} aria-hidden="true">
      ${Array.from({ length: Math.min(count, STORE_SHOWS) }, (_, i) =>
        kind === 'eggs' ? html`<${Egg} key=${i} />` : html`<svg key=${i} class="food-piece"><use href=${`#food-${i % 4}`} /></svg>`,
      )}
      ${kind === 'eggs' && html`<span class="rail-store-front"></span>`}
    </span>
  `;
}

// Every stage's ability, always open: what a chicken can do is worth seeing
// at a glance, whoever's it is.
function AbilityCards({ player, hereLabel }) {
  const { stages } = findChicken(player.chickenName);
  const { mealsToNext } = stages.find((s) => s.stage === player.stage);
  const note = (stage) => {
    if (stage === player.stage) return hereLabel;
    const left = mealsToNext - player.mealCounter;
    return stage === player.stage + 1 && left > 0 ? `${left} more ${left === 1 ? 'meal' : 'meals'}` : '';
  };
  return html`
    <div class="ability-cards">
      ${stages.map(
        (s) => html`
          <div key=${s.stage} class=${`ability-card ${s.stage === player.stage ? 'is-now' : s.stage > player.stage ? 'is-later' : ''}`}>
            <div class="ability-card-head"><span>Stage ${s.stage} · ${stageWord(player.chickenName, s.stage)}</span><i>${note(s.stage)}</i></div>
            ${s.abilities.map((a, i) => html`<p key=${i}>${a.name ? html`<b>${a.name}</b> — ` : ''}${a.text}</p>`)}
          </div>
        `,
      )}
    </div>
  `;
}

function Portrait({ player, label, children }) {
  const chicken = findChicken(player.chickenName);
  const art = chickenImagePath(player.chickenName, player.stage);
  return html`
    <div class="rail-hero">
      ${art && html`<img class="rail-hero-img" key=${art} src=${art} alt=${chicken.name} onError=${(e) => { e.currentTarget.style.display = 'none'; }} />`}
      <div class="rail-hero-scrim">
        <div class="rail-hero-name">${label}${!player.alive ? ' (out)' : ''}</div>
        <div class="rail-hero-breed">${chicken.name}, ${stageWord(player.chickenName, player.stage).toLowerCase()}</div>
        ${children}
      </div>
    </div>
  `;
}

// What else a player should know about their own weather. Mudslide deals
// everyone a card of their own, which the board's card doesn't show.
function PersonalWeather({ state, player }) {
  const own = player.personalWeatherOverride;
  if (!own) return null;
  const card = seasonCardList(own.season.toLowerCase(), state.config.eggspansion)[own.cardIndex];
  return html`<div class="ref-text">Own weather (Mudslide): <strong>${card.name}</strong> — ${card.effect}</div>`;
}

// Another player's chicken, opened from their name in the top bar.
export function Teammate({ player, state, displayName, onClose }) {
  const { mealsToNext } = findChicken(player.chickenName).stages.find((s) => s.stage === player.stage);
  const cards = [
    ...player.bonusCardHand.map((id) => ['bonus', loadBonusCards()[id]?.shorthand]),
    ...player.grubHand.map((held) => ['grub', loadGrubCards()[held.cardId]?.name]),
    ...player.lootDrops.map((name) => ['loot', name]),
  ];
  return html`
    <section class="teammate" aria-label=${displayName}>
      <${Portrait} player=${player} label=${displayName}>
        <${Hearts} health=${player.health} maxHealth=${player.maxHealth} onArt=${true} />
      <//>
      <button type="button" class="panel-close" aria-label="Close" onClick=${onClose}><${Icon} name="close" size=${16} /></button>
      <div class="teammate-body">
        <div class="teammate-facts">
          <${Icon} name="pin" size=${14} /> ${player.location} · <${Icon} name="claws" size=${14} /> attack ${player.attackStrength} · ${mealsToNext ? `${player.mealCounter} of ${mealsToNext} meals` : 'fully grown'} ·${' '}
          <${Campfire} lit=${player.extraActionTokenAvailable} size=${20} /> ${player.extraActionTokenAvailable ? 'extra action ready' : 'extra action spent'}
        </div>
        <${PersonalWeather} state=${state} player=${player} />
        <${AbilityCards} player=${player} hereLabel=${`${displayName} is here`} />
        ${cards.length > 0
          ? html`<div class="teammate-cards">${cards.map(([kind, name], i) => html`<span key=${i} class=${`kind-${kind}`}>${name}</span>`)}</div>`
          : html`<div class="ref-text">No cards in hand</div>`}
      </div>
    </section>
  `;
}

const HAND_KINDS = [
  ['bonus', 'Bonus'],
  ['grub', 'Grub'],
  ['loot', 'Loot'],
];

// The left column: this device's own chicken. The action grid, the extra
// action and End Turn belong to whoever's turn it is (`currentPlayer`), so
// watching someone else's turn still shows your own numbers and cards.
export function PlayerPanel({ player, state, dispatch, onRefuse, setPendingPick, myPlayerId, displayName, playerNames, currentPlayer, onEndTurn, onUseExtraAction, actionsSlot }) {
  const { mealsToNext } = findChicken(player.chickenName).stages.find((s) => s.stage === player.stage);
  const otherPlayers = state.players.filter((p) => p.id !== player.id && p.alive);
  const nearbyOtherPlayers = otherPlayers.filter((p) => p.location === player.location);
  // Bonus/Grub cards and revival choices are playable "any time" in the
  // engine (not turn-gated), so in a remote session each device may only
  // act on its own panel — same canAct nicety as actionBar.js.
  const canAct = myPlayerId == null || myPlayerId === player.id;
  const canActAsTurnPlayer = myPlayerId == null || myPlayerId === currentPlayer.id;
  const label = displayName ?? player.id;
  // core_rules.md never spells out a discard rule — the table's reading is
  // you can only discard once your hand actually exceeds the limit (never
  // proactively), and it's free. So the control only appears here, not a
  // standing "discard" button next to every card.
  const overBonusCardHandLimit = !heldUpgrades(player).noBonusCardHandLimit && player.bonusCardHand.length > player.bonusCardHandLimit;

  const shown = useShownPlayer(player);
  // Keyed `${kind}-${handIndex}` so a Bonus card and a Grub card can never
  // collide despite both starting their indices at 0.
  const [armedCardId, setArmedCardId] = useState(null);
  // In a short window the hand folds up into three piles, one open at a time.
  const short = useShortWindow();
  const [openPile, setOpenPile] = useState(null);
  const promptRef = useRef(null);
  useEffect(() => {
    if (armedCardId) promptRef.current?.scrollIntoView({ block: 'nearest' });
  }, [armedCardId]);
  // The free move shows up at the top of the panel, but the card that grants
  // it is played from the bottom.
  const freeMoveRef = useRef(null);
  useEffect(() => {
    if (player.pendingFreeMove) freeMoveRef.current?.scrollIntoView({ block: 'nearest' });
  }, [player.pendingFreeMove]);

  const pendingBlock = html`
    <${PersonalWeather} state=${state} player=${player} />
    ${player.pendingRevivalChoices &&
    html`<div class="dock-pending revival-choice">
      <strong>Choose your chicken to rejoin (as a Chick):</strong>
      ${!canAct && html`<span class="ref-text">(waiting for ${label}'s device)</span>`}
      ${player.pendingRevivalChoices.map(
        (name) =>
          html`<button
            key=${name}
            type="button"
            disabled=${!canAct}
            onClick=${() => dispatch({ type: 'completeRevival', playerId: player.id, chickenName: name })}
          >
            ${name}
          </button>`,
      )}
    </div>`}
    ${canAct &&
    player.pendingFreeMove &&
    html`<div ref=${freeMoveRef} class="dock-pending">
      <button
        type="button"
        onClick=${() =>
          setPendingPick({ type: 'place', title: 'Your free move', sub: 'Click where you want to go.', moverId: player.id, action: { type: 'useFreeMoveGrant', playerId: player.id } })}
      >
        Take your free move
      </button>
    </div>`}
    ${canAct &&
    activeWeatherName(state) === 'Snow' &&
    state.phase === 3 &&
    html`<div class="dock-pending"><${AdHocExchangeControls} maxEggs=${player.eggs} onUse=${(amount) => dispatch({ type: 'adHocEggExchange', playerId: player.id, amount })} /></div>`}
    ${canAct &&
    (state.boardEggs?.[player.location] ?? 0) > 0 &&
    html`<div class="dock-pending">
      <button type="button" onClick=${() => dispatch({ type: 'collectBoardEgg', playerId: player.id, location: player.location })}>
        Collect egg here (${state.boardEggs[player.location]} available)
      </button>
    </div>`}
  `;

  function armKey(kind, i) {
    return `${kind}-${i}`;
  }
  function toggleArm(key) {
    setArmedCardId((cur) => (cur === key ? null : key));
  }

  const handTiles = { bonus: [], grub: [], loot: [] };
  const armedPrompt = { value: null };

  player.bonusCardHand.forEach((id, i) => {
    const key = armKey('bonus', i);
    const card = loadBonusCards()[id];
    const effect = card?.shorthand ? BONUS_CARD_EFFECTS[card.shorthand] : undefined;
    handTiles.bonus.push(html`
      <button key=${key} type="button" data-spot=${`card:${player.id}:${i}`} class=${`rail-hand-tile kind-bonus ${armedCardId === key ? 'is-armed' : ''}`} onClick=${() => toggleArm(key)}>
        <span class="rail-hand-kicker">Bonus</span>
        <span class="rail-hand-name">${card?.shorthand ?? 'Bonus'}</span>
      </button>
    `);
    if (armedCardId === key) {
      const remainingCards = player.bonusCardHand
        .filter((_, j) => j !== i)
        .map((cid, j) => ({ index: j, label: loadBonusCards()[cid]?.shorthand ?? '?' }));
      armedPrompt.value = !canAct
        ? html`<div class="rail-play-prompt"><span class="ref-text">(waiting for ${label}'s device)</span></div>`
        : html`<${RailPlayPrompt}
            title=${card?.shorthand ?? 'Bonus Card'}
            body=${card?.description}
            effect=${effect}
            selfId=${player.id}
            otherPlayers=${otherPlayers}
            playerNames=${playerNames}
            remainingCards=${remainingCards}
            onPlay=${(params) => {
              dispatch({ type: 'playBonusCard', playerId: player.id, cardHandIndex: i, ...params });
              setArmedCardId(null);
            }}
            onPickEnemy=${(params) => {
              setPendingPick({
                type: 'cardTarget',
                actionType: 'playBonusCard',
                playerId: player.id,
                handIndexField: 'cardHandIndex',
                handIndex: i,
                step: 'target',
                extraParams: params,
              });
              setArmedCardId(null);
            }}
            onCancel=${() => setArmedCardId(null)}
          />`;
      if (canAct && overBonusCardHandLimit) {
        armedPrompt.value = html`${armedPrompt.value}<button type="button" onClick=${() => { dispatch({ type: 'discardBonusCard', playerId: player.id, cardHandIndex: i }); setArmedCardId(null); }}>Discard (over hand limit)</button>`;
      }
    }
  });

  player.grubHand.forEach((held, i) => {
    const key = armKey('grub', i);
    const card = loadGrubCards()[held.cardId];
    const effect = card?.name ? GRUB_REWARDS[card.name] : undefined;
    handTiles.grub.push(html`
      <button
        key=${key}
        type="button"
        class=${`rail-hand-tile kind-grub ${armedCardId === key ? 'is-armed' : ''}`}
        disabled=${held.rewardUsed && !isHeldUpgrade(effect)}
        onClick=${() => toggleArm(key)}
      >
        <span class="rail-hand-kicker">Grub</span>
        <span class="rail-hand-name">${card?.name ?? 'Grub'}</span>
      </button>
    `);
    if (armedCardId === key) {
      if (isHeldUpgrade(effect)) {
        const working = held.currentHealth >= Number(card.health);
        armedPrompt.value = html`<div class="rail-play-prompt">
          <div class="rail-play-prompt-title">${card.name}</div>
          <div class="rail-play-prompt-body">${card.reward}</div>
          <span class="ref-text">${working ? 'Always on while you hold it' : 'Injured, so it no longer works'}</span>
          <div class="rail-play-prompt-buttons">
            <button type="button" class="rail-play-prompt-cancel" onClick=${() => setArmedCardId(null)}>Close</button>
          </div>
        </div>`;
        return;
      }
      armedPrompt.value = !canAct
        ? html`<div class="rail-play-prompt"><span class="ref-text">(waiting for ${label}'s device)</span></div>`
        : html`<${RailPlayPrompt}
            title=${card?.name ?? 'Grub Card'}
            body=${`(${held.currentHealth}/${card?.health}) — Reward: ${card?.reward ?? '—'}`}
            effect=${effect}
            selfId=${player.id}
            otherPlayers=${otherPlayers}
            playerNames=${playerNames}
            remainingCards=${[]}
            onPlay=${(params) => {
              dispatch({ type: 'useGrubReward', playerId: player.id, grubHandIndex: i, ...params });
              setArmedCardId(null);
            }}
            onPickEnemy=${(params) => {
              setPendingPick({
                type: 'cardTarget',
                actionType: 'useGrubReward',
                playerId: player.id,
                handIndexField: 'grubHandIndex',
                handIndex: i,
                step: 'target',
                extraParams: params,
              });
              setArmedCardId(null);
            }}
            onCancel=${() => setArmedCardId(null)}
          />`;
    }
  });

  // Loot drops have their own bespoke pickers (not cardInputShape-driven)
  // — kept exactly as-is functionally, just wrapped in the same armed-tile
  // + prompt shell as Bonus/Grub for a consistent tap-to-arm feel.
  player.lootDrops.forEach((name, i) => {
    const key = armKey('loot', i);
    const loot = PREDATOR_LOOT[name];
    const remaining = lootUsesLeft(player, name);
    handTiles.loot.push(html`
      <button key=${key} type="button" class=${`rail-hand-tile kind-loot ${armedCardId === key ? 'is-armed' : ''}`} onClick=${() => toggleArm(key)}>
        <span class="rail-hand-kicker">Loot</span>
        <span class="rail-hand-name">${name}</span>
      </button>
    `);
    if (armedCardId === key) {
      const close = () => setArmedCardId(null);
      armedPrompt.value = html`
        <div class="rail-play-prompt">
          <div class="rail-play-prompt-title">${name}</div>
          <div class="rail-play-prompt-body">${findPredator(name).lootDrop ?? '—'}</div>
          ${!canAct
            ? html`<span class="ref-text">(waiting for ${label}'s device)</span>`
            : html`
                ${loot?.stash &&
                html`<${StashControls}
                  name=${name}
                  resource=${loot.stash.resource === 'egg' ? 'eggs' : 'food'}
                  remaining=${remaining}
                  otherPlayers=${otherPlayers}
                  playerNames=${playerNames}
                  onCollect=${(amount, targetPlayerId) => { dispatch({ type: 'collectFromStash', playerId: player.id, predatorName: name, amount, targetPlayerId }); close(); }}
                />`}
                ${loot?.chargedRangedAttack &&
                html`<span class="card-controls">
                  <span class="ref-text">${remaining} arrows left</span>
                  <button
                    type="button"
                    disabled=${remaining < 1}
                    onClick=${() => {
                      setPendingPick({ type: 'cardTarget', actionType: 'useArrowPack', playerId: player.id, handIndexField: 'unused', step: 'target', extraParams: {} });
                      close();
                    }}
                  >
                    Fire Arrow (pick target on board)
                  </button>
                </span>`}
                ${loot?.activatableAttackReduction &&
                html`<span class="card-controls">
                  ${remaining > 0
                    ? html`<button
                        type="button"
                        onClick=${() => {
                          setPendingPick({ type: 'cardTarget', actionType: 'useGasMask', playerId: player.id, handIndexField: 'unused', step: 'target', extraParams: {} });
                          close();
                        }}
                      >
                        Use Gas Mask (pick Predator on board)
                      </button>`
                    : html`<span class="ref-text">(used)</span>`}
                </span>`}
                ${loot?.maxUses && html`<span class="ref-text">${remaining > 0 ? `${remaining} ${remaining === 1 ? 'use' : 'uses'} left` : 'No uses left'}</span>`}
                ${loot?.everyoneAtLocationRefreshExtraAction && remaining > 0 &&
                html`<button type="button" onClick=${() => { dispatch({ type: 'useChamberstick', playerId: player.id }); close(); }}>Refresh everyone's Token here</button>`}
                ${loot?.freeDrawBonusCardForSelfOrTeammate && remaining > 0 &&
                html`<${CaveHoardControls}
                  otherPlayers=${otherPlayers}
                  playerNames=${playerNames}
                  onUse=${(targetPlayerId) => { dispatch({ type: 'useCaveHoard', playerId: player.id, targetPlayerId }); close(); }}
                />`}
                ${loot?.healEveryoneAtLocation && remaining > 0 &&
                html`<button type="button" onClick=${() => { dispatch({ type: 'useHealingPoultice', playerId: player.id }); close(); }}>
                  Heal everyone here ${loot.healEveryoneAtLocation}
                </button>`}
                ${loot?.freeMoveForSelfOrNearby && remaining > 0 &&
                html`<${SecretTunnelsControls}
                  myId=${player.id}
                  otherPlayers=${otherPlayers}
                  playerNames=${playerNames}
                  onPick=${(moverId) => {
                    setPendingPick({
                      type: 'place',
                      title: moverId === player.id ? 'Where to?' : `Where does ${playerNames?.[moverId] ?? moverId} go?`,
                      sub: 'Secret Tunnels lead anywhere. Click a place.',
                      moverId,
                      action: { type: 'useSecretTunnels', playerId: player.id, targetPlayerId: moverId === player.id ? undefined : moverId },
                    });
                    close();
                  }}
                />`}
                ${loot?.dungeonKeys &&
                (remaining > 0
                  ? html`<${DungeonKeysControls}
                      myId=${player.id}
                      nearbyOtherPlayers=${nearbyOtherPlayers}
                      playerNames=${playerNames}
                      onUse=${(targetPlayerId) => { dispatch({ type: 'useDungeonKeys', playerId: player.id, targetPlayerId }); close(); }}
                    />`
                  : html`<span class="ref-text">(used)</span>`)}
                ${loot?.grantsWeatherImmunityForTurn && remaining > 0 &&
                html`<${PortableHouseControls}
                  myId=${player.id}
                  nearbyOtherPlayers=${nearbyOtherPlayers}
                  playerNames=${playerNames}
                  onUse=${(targetPlayerId) => { dispatch({ type: 'usePortableHouse', playerId: player.id, targetPlayerId }); close(); }}
                />`}
              `}
          <div class="rail-play-prompt-buttons">
            <button type="button" class="rail-play-prompt-cancel" onClick=${close}>Close</button>
          </div>
        </div>
      `;
    }
  });

  const counts = { bonus: player.bonusCardHand.length, grub: player.grubHand.length, loot: player.lootDrops.length };
  const tiles = short ? (handTiles[openPile] ?? []) : [...handTiles.bonus, ...handTiles.grub, ...handTiles.loot];

  return html`
    <div class=${`rail-sidebar ${!player.alive ? 'dead' : ''}`}>
      <${Portrait} player=${player} label=${label}>
        <${Hearts} health=${shown.health} maxHealth=${player.maxHealth} onArt=${true} spot=${`hearts:${player.id}`} />
      <//>
      <div class="rail-hero-badges">
        <span class="rail-badge rail-badge-strength" title="The most health one attack can take off"><${Icon} name="claws" size=${15} /> Attack ${player.attackStrength}</span>
        <span class="rail-badge rail-badge-stage">Stage ${player.stage}</span>
      </div>

      <div class="rail-resources">
        <div class="rail-resource-tile rail-resource-food" data-spot=${`food:${player.id}`}>
          <${Store} kind="food" count=${shown.food} />
          <span class="rail-resource-value">${shown.food}</span>
          <span class="rail-resource-label">Food</span>
        </div>
        <div class="rail-resource-tile rail-resource-egg" data-spot=${`eggs:${player.id}`}>
          <${Store} kind="eggs" count=${shown.eggs} />
          <span class="rail-resource-value">${shown.eggs}</span>
          <span class="rail-resource-label">Eggs</span>
        </div>
        <button
          type="button"
          class=${`rail-resource-tile rail-token-btn ${currentPlayer.extraActionTokenAvailable ? 'is-ready' : 'is-spent'}`}
          title="Extra action, once per season"
          disabled=${!canActAsTurnPlayer || !currentPlayer.extraActionTokenAvailable}
          onClick=${onUseExtraAction}
        >
          <${Campfire} lit=${currentPlayer.extraActionTokenAvailable} />
          <span class="rail-resource-label">${currentPlayer.extraActionTokenAvailable ? 'Extra action' : 'Extra action used'}</span>
        </button>
      </div>

      <div class="rail-scroll-body">
        ${pendingBlock}
        <${MealCounterStrip} mealCounter=${player.mealCounter} mealsToNext=${mealsToNext} spot=${`meals:${player.id}`} />

        ${actionsSlot}

        <div class="rail-hand" data-spot=${`hand:${player.id}`}>
          ${short
            ? html`<div class="rail-piles">
                ${HAND_KINDS.map(
                  ([kind, word]) => html`
                    <button
                      key=${kind}
                      type="button"
                      class=${`rail-pile kind-${kind} ${openPile === kind ? 'is-open' : ''}`}
                      aria-expanded=${openPile === kind}
                      disabled=${counts[kind] === 0}
                      onClick=${() => {
                        setArmedCardId(null);
                        setOpenPile(openPile === kind ? null : kind);
                      }}
                    >
                      ${counts[kind]} ${word}
                    </button>
                  `,
                )}
              </div>`
            : html`<div class="rail-section-head">
                <span class="rail-section-label">In Hand</span>
                <span class="rail-section-rule"></span>
                <span class="rail-section-note">${tiles.length > 0 ? 'free to play' : 'no cards yet'}</span>
              </div>`}
          ${canAct && overBonusCardHandLimit && !armedCardId && html`<div class="rail-section-note">Too many Bonus cards. Click one to discard it.</div>`}
          ${tiles.length > 0 && html`<div class="rail-tile-grid is-hand">${tiles}</div>`}
          <div ref=${promptRef}>${armedPrompt.value}</div>
        </div>
      </div>

      <div class="rail-abilities">
        ${!short &&
        html`<div class="rail-section-head">
          <span class="rail-section-label">Abilities</span>
          <span class="rail-section-rule"></span>
        </div>`}
        <${AbilityCards} player=${player} hereLabel="you are here" />
      </div>

      <button
        type="button"
        class="end-turn rail-end-turn"
        disabled=${!canActAsTurnPlayer}
        onClick=${() => (player.pendingForcedRelocation ? onRefuse('First pick where you land, on the board.') : onEndTurn())}
      >
        End Turn
      </button>
    </div>
  `;
}
