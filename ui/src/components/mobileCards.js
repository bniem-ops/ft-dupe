// "Your cards" on a phone: Bonus Cards, Grubs and Loot in three piles, one
// card shown large with its buttons, the rest in a strip below. The computer
// version is the "In Hand" part of playerPanel.js.
import { html } from 'htm/preact';
import { useState } from 'preact/hooks';
import { loadBonusCards, loadGrubCards, findPredator, BONUS_CARD_EFFECTS, GRUB_REWARDS, heldUpgrades, isHeldUpgrade, lootUsesLeft, parseIntField } from '../engine.js';
import { grubImagePath } from '../grubArt.js';
import { predatorImagePath } from '../predatorArt.js';
import { splitLoot } from '../moments.js';
import { cardUses, lootUse } from '../cardUses.js';
import { cardInputShape } from './playerPanel.js';
import { ALL_LOCATIONS } from './mobileMove.js';
import { Icon, Art, Screen, Chips, upTo } from './mobileParts.js';

const TABS = [
  { id: 'bonus', label: 'Bonus' },
  { id: 'grubs', label: 'Grubs' },
  { id: 'loot', label: 'Loot' },
];

export const overHandLimit = (player) => !heldUpgrades(player).noBonusCardHandLimit && player.bonusCardHand.length > player.bonusCardHandLimit;

const bonusName = (cardId) => loadBonusCards()[cardId]?.shorthand.replaceAll('->', '→') ?? 'Bonus card';

// A "Permanent Upgrade" Grub works while it's held, unless it was hurt
// shielding its holder. Any other Grub is used up by playing it.
function grubStatus(card, held) {
  const upgrade = isHeldUpgrade(GRUB_REWARDS[card.name]);
  const hurt = held.currentHealth < parseIntField(card.health, 0);
  return { alwaysOn: upgrade && !hurt, hurt: upgrade && hurt, used: upgrade ? hurt : held.rewardUsed };
}

// A Bonus Card or Grub Reward's buttons. With nothing to pick, each way of
// using it is a button that uses it. Otherwise the button says what it will
// do once everything is picked.
function UseCard({ effect, player, others, playerNames, otherCards, bonusDiscard, onPlay, onPickEnemy }) {
  const uses = cardUses(effect);
  const shape = cardInputShape(effect);
  const takesDiscarded = !!effect.takeSpecificBonusCardFromDiscard;
  const mayTrade = !!effect.redrawWeatherOrCallEggExchange;
  const [option, setOption] = useState(uses[0].option);
  const [who, setWho] = useState('');
  const [amount, setAmount] = useState(1);
  const [card, setCard] = useState(null);
  const [stage, setStage] = useState(1);

  const needsOther = shape.needsExtraCardDiscard && option === 2;
  const needsEggs = mayTrade && option === 2;
  const picksMore = shape.needsTeammate || shape.needsAmount || shape.needsExtraCardDiscard || takesDiscarded || mayTrade;

  function use(chosen) {
    const params = {
      option: chosen,
      targetPlayerId: shape.needsTeammate ? who : undefined,
      amount: shape.needsAbilityStage ? stage : shape.needsAmount || needsEggs ? amount : undefined,
      discardExtraCardIndex: needsOther || shape.needsCopiedCard || takesDiscarded ? card : undefined,
    };
    (shape.needsEnemy ? onPickEnemy : onPlay)(params);
  }

  if (!picksMore) {
    return uses.map((u) => html`<button key=${u.label} type="button" class="mp-main" onClick=${() => use(u.option)}>${u.label}</button>`);
  }

  const people = [...(shape.allowSelfAsTarget ? [{ id: player.id, label: 'Me' }] : []), ...others.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))];
  const teammate = others.find((p) => p.id === who);
  const cardChoices = needsOther
    ? otherCards
    : shape.needsCopiedCard
      ? (teammate?.bonusCardHand ?? []).map((id, i) => ({ id: i, label: bonusName(id) }))
      : takesDiscarded
        ? bonusDiscard.map((id, i) => ({ id: i, label: bonusName(id) }))
        : null;
  const missing =
    (shape.needsTeammate && !who) || (cardChoices && !cardChoices.some((c) => c.id === card)) || (needsEggs && player.eggs < 1);
  return html`
    ${uses.length > 1 && html`<${Chips} label="Pick one" options=${uses.map((u) => ({ id: u.option, label: u.label }))} value=${option} onPick=${(o) => { setOption(o); setCard(null); }} />`}
    ${shape.needsTeammate &&
    (people.length > 0
      ? html`<${Chips} label="Who for?" options=${people} value=${who} onPick=${(id) => { setWho(id); setCard(null); setStage(1); }} />`
      : html`<p class="mp-small">Needs a teammate.</p>`)}
    ${shape.needsAbilityStage && teammate && html`<${Chips} label="Which ability?" options=${upTo(teammate.stage).map((s) => ({ ...s, label: `Stage ${s.id}` }))} value=${stage} onPick=${setStage} />`}
    ${cardChoices &&
    (!shape.needsCopiedCard || teammate) &&
    (cardChoices.length > 0
      ? html`<${Chips} label=${needsOther ? 'Discard which card?' : 'Which card?'} options=${cardChoices} value=${card} onPick=${setCard} />`
      : html`<p class="mp-small">No cards to pick from.</p>`)}
    ${shape.needsAmount && html`<${Chips} label="How many?" options=${upTo(shape.maxAmount)} value=${amount} onPick=${setAmount} />`}
    ${needsEggs && (player.eggs > 0 ? html`<${Chips} label="How many eggs?" options=${upTo(player.eggs)} value=${amount} onPick=${setAmount} />` : html`<p class="mp-small">You have no eggs.</p>`)}
    <button type="button" class="mp-main" disabled=${missing} onClick=${() => use(option)}>${uses.length > 1 ? 'Use it' : uses[0].label}</button>
  `;
}

function UseLoot({ use, player, others, playerNames, onAct, onPickEnemy }) {
  const nearby = others.filter((p) => p.location === player.location);
  const [who, setWho] = useState(player.id);
  const [amount, setAmount] = useState(1);
  const [place, setPlace] = useState('');
  if (use.spent) return html`<p class="mp-always">${use.left?.endsWith('left') ? 'None left' : 'Already used'}</p>`;
  const choice = { who: who === player.id && !use.whoAlways ? undefined : who, amount: Math.min(amount, use.amount ?? 1), place };
  return html`
    ${use.left && html`<p class="mp-small">${use.left}</p>`}
    ${use.who && nearby.length > 0 && html`<${Chips} label="Who for?" options=${[{ id: player.id, label: 'Me' }, ...nearby.map((p) => ({ id: p.id, label: playerNames?.[p.id] ?? p.id }))]} value=${who} onPick=${setWho} />`}
    ${use.amount > 1 && html`<${Chips} label="How many?" options=${upTo(use.amount)} value=${choice.amount} onPick=${setAmount} />`}
    ${use.place && html`<${Chips} label="Where to?" options=${ALL_LOCATIONS.map((l) => ({ id: l, label: l }))} value=${place} onPick=${setPlace} />`}
    <button type="button" class="mp-main" disabled=${use.place && !place} onClick=${() => (use.target ? onPickEnemy(use.actionType) : onAct(use.action(choice)))}>${use.label}</button>
  `;
}

export function MobileCards({ state, dispatch, setPendingPick, player, playerNames, tab, onTab, onBack, onPlayed }) {
  const [picked, setPicked] = useState(0);
  const others = state.players.filter((p) => p.id !== player.id && p.alive);
  const over = overHandLimit(player);
  const act = (action) => {
    dispatch({ playerId: player.id, ...action });
    onPlayed();
  };
  const arm = (actionType, handIndexField, handIndex, extraParams) =>
    setPendingPick({ type: 'cardTarget', step: 'target', actionType, playerId: player.id, handIndexField, handIndex, extraParams });

  const cards = {
    bonus: player.bonusCardHand.map((id, i) => {
      const card = loadBonusCards()[id];
      return { name: bonusName(id), text: card.description, effect: BONUS_CARD_EFFECTS[card.shorthand], play: 'playBonusCard', field: 'cardHandIndex', index: i };
    }),
    grubs: player.grubHand.map((held, i) => {
      const card = loadGrubCards()[held.cardId];
      return { name: card.name, text: card.reward, art: grubImagePath(card.name), effect: GRUB_REWARDS[card.name], ...grubStatus(card, held), play: 'useGrubReward', field: 'grubHandIndex', index: i };
    }),
    loot: player.lootDrops.map((from) => {
      const { name, text } = splitLoot(findPredator(from).lootDrop);
      return { name, text: `${text}. From ${from}.`.replaceAll('..', '.'), art: predatorImagePath(from, 1) ?? predatorImagePath(from, 2), loot: lootUse(from, lootUsesLeft(player, from)), from };
    }),
  };
  const mine = cards[tab];
  const at = Math.min(picked, mine.length - 1);
  const card = mine[at];
  const sub = {
    bonus: heldUpgrades(player).noBonusCardHandLimit ? 'Hold as many as you like' : `You can hold ${player.bonusCardHandLimit} bonus cards`,
    grubs: 'Hold as many grubs as you like',
    loot: 'You keep loot even if you die',
  }[tab];

  const controls = () => {
    if (card.from) {
      return card.loot && (!card.loot.passive || card.loot.spent)
        ? html`<${UseLoot} use=${card.loot} player=${player} others=${others} playerNames=${playerNames} onAct=${act} onPickEnemy=${(type) => arm(type, 'unused', undefined, {})} />`
        : html`<p class="mp-always"><${Icon} name="check" />Always on, nothing to tap${card.loot?.left ? `. ${card.loot.left}` : ''}</p>`;
    }
    if (card.alwaysOn) return html`<p class="mp-always"><${Icon} name="check" />Always on, nothing to tap</p>`;
    if (card.hurt) return html`<p class="mp-always">Injured, so it no longer works</p>`;
    if (card.used) return html`<p class="mp-always">Already used</p>`;
    if (!card.effect) return html`<p class="mp-always">This card can’t be played yet</p>`;
    return html`<${UseCard}
      effect=${card.effect}
      player=${player}
      others=${others}
      playerNames=${playerNames}
      otherCards=${player.bonusCardHand.filter((_, j) => j !== card.index).map((id, j) => ({ id: j, label: bonusName(id) }))}
      bonusDiscard=${state.bonusDeck.discard}
      onPlay=${(params) => act({ type: card.play, [card.field]: card.index, ...params })}
      onPickEnemy=${(params) => arm(card.play, card.field, card.index, params)}
    />`;
  };

  return html`
    <${Screen} title="Your cards" sub=${sub} icon="close" onBack=${onBack} class="mp-cards">
      <div class="mp-tabs">
        ${TABS.map(
          (t) => html`<button key=${t.id} type="button" class=${`is-${t.id}`} aria-pressed=${t.id === tab} onClick=${() => { onTab(t.id); setPicked(0); }}>${t.label} ${cards[t.id].length}</button>`,
        )}
      </div>
      <div class="mp-card-stage">
        ${!card
          ? html`<p class="mp-empty">${{ bonus: 'No bonus cards. Draw one on your turn.', grubs: 'No grubs yet. Beat one to win it.', loot: 'No loot yet. Beat a predator to win some.' }[tab]}</p>`
          : html`
              <article key=${`${tab}-${at}-${card.name}`} class="mp-card">
                ${card.art && html`<${Art} src=${card.art} name=${card.name} />`}
                <div>
                  <h2>${card.name}</h2>
                  <p class="mp-prose">${card.text}</p>
                  ${controls()}
                  ${tab === 'bonus' && over && html`<button type="button" class="mp-second" onClick=${() => { dispatch({ type: 'discardBonusCard', playerId: player.id, cardHandIndex: card.index }); setPicked(0); }}>Discard it, you have too many</button>`}
                </div>
              </article>
            `}
      </div>
      ${mine.length > 1 &&
      html`<div class=${`mp-strip is-${tab}`}>
        ${mine.map(
          (c, i) => html`
            <button key=${i} type="button" class=${c.used || c.loot?.spent ? 'is-used' : ''} aria-pressed=${i === at} onClick=${() => setPicked(i)}>
              ${c.art && html`<${Art} src=${c.art} name=${c.name} />`}
              <span>${c.name}</span>
            </button>
          `,
        )}
      </div>`}
    <//>
  `;
}
