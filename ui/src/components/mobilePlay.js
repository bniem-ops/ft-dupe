// The game on a phone (design canvas "Phone redesign", 2026-12): one screen
// that never scrolls. The top is a picture of the place your chicken is
// standing, with whatever can be fought there; below it are your numbers, the
// actions that work in this place, your three piles of cards and End turn.
// Everything else (map, attack, cards, flock, your chicken) is a full screen
// of its own. The end of the day is mobileDayEnd.js. Styles: ui/mobile.css.
//
// What's shown follows myPlayer, this device's own seat, so a teammate's
// turn never looks like yours. Actions belong to currentPlayer.
import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  findChicken,
  activeWeatherName,
  activeWeatherEffect,
  getOwnAndBorrowedAbilities,
  seasonCardList,
} from '../engine.js';
import { useShownPlayer } from '../shownCounts.js';
import { chickenImagePath, stageWord } from '../chickenArt.js';
import { predatorImagePath } from '../predatorArt.js';
import { grubImagePath } from '../grubArt.js';
import { WalkingGround, playerColor, BOARD_ANCHORS, LOCATION_ANCHOR_KEY, boardImageForDifficulty } from './board.js';
import { healCap, eatCap, hasSpecialAbilities } from './actionBar.js';
import { ProductionReveal } from './productionReveal.js';
import { EffectsControls } from './effectsControls.js';
import { ReactionRow, ReactButton } from './reactions.js';
import { MobileMove, ALL_LOCATIONS } from './mobileMove.js';
import { MobileCards, overHandLimit } from './mobileCards.js';
import { MobileTargetPicker, grubTruce } from './mobileTarget.js';
import { EggSwap } from './mobileEggs.js';
import { Icon, Art, Health, Screen, faceUpGrub } from './mobileParts.js';

const nameIn = (playerNames) => (p) => playerNames?.[p.id] ?? p.id;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// --- The picture ---

// The board art is drawn this many times wider than the screen, with the
// place in the middle.
const ZOOM = 3.2;
const ZOOM_TALL = 1.95; // roughly how much taller than the picture it is
const into = (percent, zoom) => Math.min(100, Math.max(0, (percent - 50 / zoom) / (1 - 1 / zoom)));

function sceneryStyle(state, place) {
  const { x, y } = BOARD_ANCHORS[LOCATION_ANCHOR_KEY[place]];
  return {
    backgroundImage: `url(${boardImageForDifficulty(state.config.difficulty)})`,
    backgroundPosition: `${into(x, ZOOM)}% ${into(y, ZOOM_TALL)}%`,
  };
}

// The other places are off the edge of the picture. These mark which edge,
// so a chicken arriving walks in from the right direction.
function offstage(from, place) {
  const a = BOARD_ANCHORS[LOCATION_ANCHOR_KEY[from]];
  const b = BOARD_ANCHORS[LOCATION_ANCHOR_KEY[place]];
  const reach = 46 / Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return { left: `${50 + (b.x - a.x) * reach}%`, top: `${55 + (b.y - a.y) * reach * 0.8}%` };
}

function PredatorHere({ predator, onTap, canAttack }) {
  if (!predator) return null;
  if (!predator.revealed) {
    return html`
      <div class="mp-boss" data-spot=${`foe:${predator.name}`}>
        <b>?</b>
        <strong>The boss</strong>
        <span>Turns over once the other three are beaten</span>
      </div>
    `;
  }
  if (predator.defeated) {
    return html`
      <div class="mp-safe" data-spot=${`foe:${predator.name}`}>
        <strong><${Icon} name="check" />Safe now</strong>
        <span>${predator.name} is beaten and won’t come back.</span>
      </div>
    `;
  }
  return html`
    <button type="button" class="mp-foe" data-spot=${`foe:${predator.name}`} onClick=${onTap}>
      <${Art} src=${predatorImagePath(predator.name, predator.stage)} name=${predator.name} />
      <span class="mp-foe-facts">
        <b>${predator.name}</b>
        <span><${Health} value=${predator.health} max=${predator.maxHealth} />${predator.health}/${predator.maxHealth}</span>
      </span>
      ${canAttack && html`<span class=${`mp-strike ${predator.cannotBeAttackedToday ? 'is-off' : ''}`}>${predator.cannotBeAttackedToday ? 'Not today' : html`<${Icon} name="claws" size=${18} />Attack`}</span>`}
    </button>
  `;
}

// The wrapper is what tableMoves.js turns over when the Grub changes.
function GrubHere({ side, deckSide, onTap, canAttack, truce }) {
  const card = faceUpGrub(deckSide);
  if (!card) return null;
  const { currentHealth } = deckSide.faceUp;
  return html`
    <div class="mp-grub" data-spot=${`grub:${side}`}>
      <button type="button" onClick=${onTap}>
        <${Art} src=${grubImagePath(card.name)} name=${card.name} />
        <span><b>${card.name}</b><i>Grub, ${currentHealth} health</i></span>
        ${canAttack && html`<span class=${`mp-strike ${truce ? 'is-off' : ''}`}>${truce ? 'Not today' : currentHealth > 0 ? 'Attack' : 'Take it'}</span>`}
      </button>
    </div>
  `;
}

function GrubElsewhere({ side, deckSide, onTap, canAttack }) {
  const card = faceUpGrub(deckSide);
  if (!card) return null;
  return html`
    <div class="mp-far-grub" data-spot=${`grub:${side}`}>
      <button type="button" onClick=${onTap}>
        <${Art} src=${grubImagePath(card.name)} name=${card.name} />
        <span>
          <i>${canAttack ? 'Attack from here' : side === 'inside' ? 'Grub in the Coop' : 'Grub outside'}</i>
          <b>${card.name} <${Icon} name="heart" size=${14} color="var(--mp-heart)" />${deckSide.faceUp.currentHealth}</b>
        </span>
      </button>
    </div>
  `;
}

function Token({ player, name, color, mine, onTap }) {
  const face = html`
    <${Art} src=${chickenImagePath(player.chickenName, player.stage)} name=${name} />
    <span class="mp-token-name">${name}</span>
  `;
  return mine
    ? html`<button type="button" class="mp-token is-mine" data-spot=${`chicken:${player.id}`} aria-label="Your chicken" onClick=${onTap}>${face}</button>`
    : html`<span class="mp-token" data-spot=${`chicken:${player.id}`} style=${{ '--seat': color }}>${face}</span>`;
}

// Decks and discard piles aren't on this screen, but cards still fly to and
// from them.
const PILE_SPOTS = { bonusDiscard: [90, 4], grubDiscard: [96, 4] };

function Scene({ state, player, playerNames, attackable, onTarget, onYou, badge, children }) {
  const place = player.location;
  const side = place === 'Coop' ? 'inside' : 'outside';
  const other = side === 'inside' ? 'outside' : 'inside';
  const predator = state.predators.find((p) => p.location === place);
  const mates = state.players.filter((p) => p.alive && p.id !== player.id && p.location === place);
  const nameOf = nameIn(playerNames);
  return html`
    <div class="mp-scene" data-spot="board">
      <div class="mp-scenery" style=${sceneryStyle(state, place)}></div>
      <span class="mp-ground" data-spot=${`place:${place}`}></span>
      ${ALL_LOCATIONS.filter((l) => l !== place).map((l) => html`<span key=${l} class="mp-offstage" data-spot=${`place:${l}`} style=${offstage(place, l)}></span>`)}
      ${Object.entries(PILE_SPOTS).map(([spot, [left, top]]) => html`<span key=${spot} class="painted-spot" data-spot=${spot} style=${{ left: `${left}%`, top: `${top}%` }}></span>`)}
      ${children}
      <h1>${place}</h1>
      <div class="mp-stage">
        <div class="mp-stage-left">
          <${GrubHere} side=${side} deckSide=${state.grubDecks[side]} canAttack=${attackable.grub(side)} truce=${grubTruce(state, player)} onTap=${() => onTarget('grub', side)} />
          <div class="mp-tokens">
            ${player.alive &&
            html`<span class="mp-you">
              <${Token} player=${player} name="You" mine onTap=${onYou} />
              ${badge && html`<button type="button" class="mp-badge" onClick=${onYou}>Special<span> move</span></button>`}
            </span>`}
            ${mates.length > 0 &&
            html`<span class=${`mp-mates ${mates.length > 2 ? 'is-crowded' : ''}`}>
              ${mates.map((p) => html`<${Token} key=${p.id} player=${p} name=${nameOf(p)} color=${playerColor(state, p.id)} />`)}
            </span>`}
          </div>
        </div>
        <div class="mp-stage-right">
          <${PredatorHere} predator=${predator} canAttack=${predator && attackable.predator(predator)} onTap=${() => onTarget('predator', predator.name)} />
          <${GrubElsewhere} side=${other} deckSide=${state.grubDecks[other]} canAttack=${attackable.grub(other)} onTap=${() => onTarget('grub', other)} />
        </div>
      </div>
      <${WalkingGround} />
    </div>
  `;
}

// --- Actions ---

const TILES = {
  forage: { label: 'Forage', sub: 'find food' },
  eat: { label: 'Eat', sub: '1 food each' },
  layEgg: { label: 'Lay egg', sub: '+1 egg' },
  heal: { label: 'Heal', sub: '1 food each' },
  brood: { label: 'Brood', sub: 'bring one back' },
  drawCard: { label: 'Draw', sub: 'a bonus card' },
  move: { label: 'Move', sub: 'anywhere' },
};

// Which actions this place allows. Mirrors the engine's own checks
// (actions.ts), which have the last word.
function actionsHere(state, player) {
  const inside = player.location === 'Coop';
  const asInside = inside || player.pendingMayActAsInsideThisTurn || getOwnAndBorrowedAbilities(player).some((a) => a.mayPerformInsideActionsOutside);
  const mayEat = !inside || activeWeatherEffect(state, player.id)?.allowsEatInside;
  return [
    ...(inside ? [] : ['forage']),
    ...(mayEat ? ['eat'] : []),
    ...(asInside ? ['layEgg', 'heal'] : []),
    ...(asInside && state.players.some((p) => !p.alive) ? ['brood'] : []),
    'drawCard',
    'move',
  ];
}

// Why an action can't be used right now, in the tile's own small print.
function whyNot(key, player) {
  const stuck = player.statusEffectsUntilNextEggExchange;
  if (key === 'layEgg' && player.stage === 1) return 'not for chicks';
  if (key === 'eat') {
    if (eatCap(player.stage) < 1) return 'fully grown';
    if (stuck.includes('cannotEat')) return 'not allowed yet';
    if (player.food < 1) return 'needs food';
  }
  if (key === 'heal') {
    if (player.health >= player.maxHealth) return 'full health';
    if (stuck.includes('cannotHeal')) return 'not allowed yet';
    if (player.food < 1) return 'needs food';
  }
  if (key === 'move' && stuck.includes('cannotLeaveLocation')) return 'stuck here';
  return null;
}

function Actions({ state, dispatch, player, playerNames, setPendingPick, onMove }) {
  // { key, options } while an action needs a number or a name.
  const [asking, setAsking] = useState(null);
  const spent = state.actionsRemainingThisTurn <= 0;
  const keys = actionsHere(state, player);
  // Anything half-chosen is off once the turn or the place has moved on.
  useEffect(() => setAsking(null), [player.location, spent]);

  const run = (action) => {
    setAsking(null);
    dispatch({ playerId: player.id, ...action });
  };
  const amounts = (key, most) =>
    most > 1
      ? setAsking({ title: key === 'eat' ? 'Eat how much?' : 'Heal how many hearts?', options: Array.from({ length: most }, (_, i) => ({ label: String(i + 1), action: { type: key, amount: i + 1 } })) })
      : run({ type: key, amount: 1 });

  const tap = {
    forage: () => run({ type: 'forage' }),
    layEgg: () => run({ type: 'layEgg' }),
    eat: () => amounts('eat', Math.min(eatCap(player.stage), player.food)),
    heal: () => amounts('heal', Math.min(healCap(player.stage), player.food, player.maxHealth - player.health)),
    // Foresight reveals two cards and lets you pick (foresightPicker.js).
    drawCard: () =>
      getOwnAndBorrowedAbilities(player).some((a) => a.drawTwoKeepOne) ? setPendingPick({ type: 'drawTwoKeepOne', playerId: player.id }) : run({ type: 'drawCard' }),
    move: onMove,
    brood: () => {
      const dead = state.players.filter((p) => !p.alive);
      const revive = (p) => ({ type: 'brood', targetPlayerId: p.id });
      if (dead.length === 1) run(revive(dead[0]));
      else setAsking({ title: 'Bring who back?', options: dead.map((p) => ({ label: nameIn(playerNames)(p), action: revive(p) })) });
    },
  };

  if (asking) {
    return html`
      <div class="mp-asking">
        <span>${asking.title}</span>
        <div>
          ${asking.options.map((o) => html`<button key=${o.label} type="button" onClick=${() => run(o.action)}>${o.label}</button>`)}
          <button type="button" class="is-cancel" aria-label="Cancel" onClick=${() => setAsking(null)}><${Icon} name="close" /></button>
        </div>
      </div>
    `;
  }
  return html`
    <div class=${`mp-tiles ${keys.length > 4 ? 'is-many' : ''}`}>
      ${keys.map((key) => {
        const reason = whyNot(key, player);
        return html`
          <button key=${key} type="button" class=${`mp-tile is-${key}`} disabled=${spent || !!reason} onClick=${tap[key]} data-spot=${key === 'drawCard' ? 'bonusDeck' : undefined}>
            <${Icon} name=${key} size=${26} />
            <b>${TILES[key].label}</b>
            <span>${reason ?? TILES[key].sub}</span>
          </button>
        `;
      })}
    </div>
  `;
}

function Watching({ state, player, me, playerNames, lastLine }) {
  const name = nameIn(playerNames)(player);
  const living = state.turnOrder.map((id) => state.players.find((p) => p.id === id)).filter((p) => p.alive);
  const next = living[(living.indexOf(player) + 1) % living.length];
  // Someone who's in the picture already has a token for things to fly to.
  const elsewhere = player.location !== me.location || !me.alive;
  return html`
    <div class="mp-watching">
      <span data-spot=${elsewhere ? `chicken:${player.id}` : undefined}><${Art} src=${chickenImagePath(player.chickenName, player.stage)} name=${name} /></span>
      <div>
        <b>${name} is playing</b>
        <span>${lastLine}</span>
        <span>${plural(state.actionsRemainingThisTurn, 'action')} left.${me.alive && next === me ? ' You’re next.' : ''}</span>
      </div>
    </div>
  `;
}

// --- Numbers and cards ---

function Stats({ player, extraAction }) {
  const shown = useShownPlayer(player);
  const { mealsToNext } = findChicken(player.chickenName).stages.find((s) => s.stage === player.stage);
  return html`
    <div class="mp-stats">
      <span data-spot=${`hearts:${player.id}`} aria-label="Hearts"><${Icon} name="heart" color="var(--mp-heart)" />${shown.health}/${player.maxHealth}</span>
      <span data-spot=${`food:${player.id}`} aria-label="Food"><${Icon} name="food" color="#e0bd6a" />${shown.food}</span>
      <span data-spot=${`eggs:${player.id}`} aria-label="Eggs"><${Icon} name="egg" color="#f3e4cb" />${shown.eggs}</span>
      <span data-spot=${`meals:${player.id}`} aria-label="Meals until you grow"><${Icon} name="meal" color="#a8c98e" />${mealsToNext ? `${player.mealCounter}/${mealsToNext}` : 'grown'}</span>
      ${extraAction && html`<button type="button" class="mp-extra" onClick=${extraAction}>+1 action</button>`}
    </div>
  `;
}

function Piles({ player, onOpen }) {
  const piles = [
    ['bonus', 'Bonus', player.bonusCardHand.length],
    ['grubs', 'Grubs', player.grubHand.length],
    ['loot', 'Loot', player.lootDrops.length],
  ];
  return html`
    <div class="mp-piles" data-spot=${`hand:${player.id}`}>
      ${piles.map(
        ([tab, label, count]) => html`
          <button key=${tab} type="button" class=${`is-${tab} ${count > 1 ? 'is-stack' : ''} ${count === 0 ? 'is-none' : ''}`} aria-label=${`${label} cards: ${count}`} onClick=${() => onOpen(tab)}>
            <b>${count}</b><span>${label}</span>
          </button>
        `,
      )}
    </div>
  `;
}

// --- Full screens ---

function StatLine({ player }) {
  return html`
    <span class="mp-statline">
      <span><${Icon} name="heart" size=${17} color="var(--mp-heart)" />${player.health}/${player.maxHealth}</span>
      <span><${Icon} name="food" size=${17} color="#e0bd6a" />${player.food}</span>
      <span><${Icon} name="egg" size=${17} color="#f3e4cb" />${player.eggs}</span>
    </span>
  `;
}

function Flock({ state, me, playerNames, onInspect, onPlayer, onLog, onHelp, onEndGame, onBack }) {
  const mates = state.players.filter((p) => p.id !== me.id);
  return html`
    <${Screen} title=${mates.length > 0 ? 'The flock' : 'The table'} sub="Beat all four predators before Fall ends" icon="close" onBack=${onBack}>
      <div class="mp-scroll">
        ${mates.length > 0 &&
        html`<div class="mp-rows">
          ${mates.map(
            (p) => html`
              <button key=${p.id} type="button" class=${`mp-row is-mate ${p.alive ? '' : 'is-out'}`} style=${{ '--seat': playerColor(state, p.id) }} onClick=${() => onPlayer(p.id)}>
                <${Art} src=${chickenImagePath(p.chickenName, p.stage)} name=${p.chickenName} />
                <span class="mp-row-text">
                  <b>${nameIn(playerNames)(p)}</b>
                  ${p.alive ? html`<${StatLine} player=${p} />` : html`<span>Out for now. Brood in the Coop to bring them back.</span>`}
                  ${p.alive && html`<span>${p.location}</span>`}
                </span>
              </button>
            `,
          )}
        </div>`}
        <h2>Predators</h2>
        <div class="mp-foes">
          ${state.predators.map((p) =>
            !p.revealed
              ? html`<div key=${p.name} class="mp-foe-card"><span class="mp-foe-hidden">?</span><div><b>The boss</b><span>In the ${p.location}</span></div></div>`
              : html`
                  <button key=${p.name} type="button" class=${`mp-foe-card ${p.defeated ? 'is-beaten' : ''}`} onClick=${() => onInspect('predator', p.name)} disabled=${p.defeated}>
                    <${Art} src=${predatorImagePath(p.name, p.stage)} name=${p.name} />
                    <div>
                      <b>${p.name}</b>
                      ${p.defeated
                        ? html`<span><${Icon} name="check" size=${16} />Beaten</span>`
                        : html`<span class="mp-foe-line"><${Health} value=${p.health} max=${p.maxHealth} />${p.health}/${p.maxHealth}</span><span>${p.location}</span>`}
                    </div>
                  </button>
                `,
          )}
        </div>
        <h2>Game</h2>
        <div class="mp-game">
          <div class="mp-game-fx"><span>Sound and speed</span><${EffectsControls} /></div>
          <button type="button" class="mp-second" onClick=${onLog}>What happened so far</button>
          <button type="button" class="mp-second" onClick=${onHelp}>How to play</button>
          <button type="button" class="mp-second" onClick=${onEndGame}>Leave or end the game</button>
        </div>
      </div>
    <//>
  `;
}

// Anyone's chicken: what it can do at each stage, and for your own, on your
// turn, the special moves you can make right now.
function Chicken({ player, name, mine, specials, onBack }) {
  const chicken = findChicken(player.chickenName);
  const { mealsToNext } = chicken.stages.find((s) => s.stage === player.stage);
  return html`
    <${Screen} title=${name} sub=${`${chicken.name}, ${stageWord(player.chickenName, player.stage).toLowerCase()}`} icon="close" onBack=${onBack}>
      <div class="mp-scroll">
        <div class="mp-chicken">
          <${Art} src=${chickenImagePath(player.chickenName, player.stage)} name=${chicken.name} />
          <div>
            <${StatLine} player=${player} />
            <span>Hits for up to ${player.attackStrength}</span>
            <span>${mealsToNext ? `${player.mealCounter} of ${plural(mealsToNext, 'meal')} to grow` : 'Fully grown'}</span>
            <span>${player.extraActionTokenAvailable ? 'Extra action ready' : 'Extra action used this season'}</span>
            <span>${[plural(player.bonusCardHand.length, 'bonus card'), plural(player.grubHand.length, 'grub'), `${player.lootDrops.length} loot`].join(', ')}</span>
          </div>
        </div>
        ${specials && html`<h2>Special moves</h2><div class="mp-specials">${specials}</div>`}
        <h2>${mine ? 'What your chicken can do' : 'What it can do'}</h2>
        ${chicken.stages.map(
          (s) => html`
            <div key=${s.stage} class=${`mp-ability ${s.stage > player.stage ? 'is-later' : ''}`}>
              <b>${stageWord(player.chickenName, s.stage)}${s.stage === player.stage ? ', now' : s.stage > player.stage ? ', later' : ''}</b>
              ${s.abilities.map((a, i) => html`<p key=${i} class="mp-prose">${a.name && html`<strong>${a.name}.</strong> `}${a.text}</p>`)}
              <p class="mp-small">Each turn: ${s.production}</p>
            </div>
          `,
        )}
      </div>
    <//>
  `;
}

const PHASE_DAYS = { 1: 'days 1 and 2', 2: 'days 3 to 5', 3: 'days 6 and 7' };

function Weather({ state, player, onBack }) {
  // Mudslide deals everyone a card of their own.
  const own = player.personalWeatherOverride;
  const active = own ?? state.weather.active;
  const card = active ? seasonCardList((own ? own.season : state.season).toLowerCase(), state.config.eggspansion)[active.cardIndex] : null;
  return html`
    <${Screen} title=${card?.name ?? 'Weather'} sub=${`${state.season}, ${PHASE_DAYS[state.phase]}`} icon="close" onBack=${onBack}>
      <div class="mp-scroll">
        ${own && html`<p class="mp-small">Mudslide gave everyone their own weather. This is yours.</p>`}
        <p class="mp-prose is-large">${card?.effect || 'No special effect.'}</p>
      </div>
    <//>
  `;
}

function Revival({ player, dispatch }) {
  return html`
    <${Screen} title="You’re coming back!" sub="Pick your new chicken. You start again as a chick.">
      <div class="mp-scroll">
        <div class="mp-rows">
          ${player.pendingRevivalChoices.map((name) => {
            const first = findChicken(name).stages[0];
            return html`
              <button key=${name} type="button" class="mp-row is-tall" onClick=${() => dispatch({ type: 'completeRevival', playerId: player.id, chickenName: name })}>
                <${Art} src=${chickenImagePath(name, 1)} name=${name} />
                <span class="mp-row-text"><b>${name}</b><span>${first.abilities.map((a) => a.text).join(' ')}</span></span>
              </button>
            `;
          })}
        </div>
      </div>
    <//>
  `;
}

// --- Putting it together ---

export function MobilePlay({
  state,
  dispatch,
  pendingPick,
  setPendingPick,
  myPlayerId,
  playerNames,
  myPlayer,
  currentPlayer,
  onEndTurn,
  onUseExtraAction,
  recentLog,
  formatLogEntry,
  onInspectTarget,
  onShowHowToPlay,
  actionBarFactory,
  reactions,
  onEndGame,
}) {
  // null is the table. Otherwise { name, ... }.
  const [screen, setScreen] = useState(null);
  const [tab, setTab] = useState('bonus');
  const toTable = () => {
    setScreen(null);
    setPendingPick(null);
  };
  const together = state.players.length > 1;
  const canAct = myPlayerId == null || myPlayerId === currentPlayer.id;
  const hasActions = canAct && state.actionsRemainingThisTurn > 0;
  const weatherName = activeWeatherName(state, myPlayer.id);

  // Whatever I had open belongs to the turn it was opened in.
  const turn = `${state.season}|${state.day}|${state.currentPlayerIndex}`;
  const turnRef = useRef(turn);
  useEffect(() => {
    if (turnRef.current !== turn && ['move', 'chicken'].includes(screen?.name)) setScreen(null);
    turnRef.current = turn;
  }, [turn]);

  const mySide = myPlayer.location === 'Coop' ? 'inside' : 'outside';
  const reachesAllGrubs = getOwnAndBorrowedAbilities(myPlayer).some((a) => a.mayAttackGrubsFromAnyLocation);
  const attackable = {
    predator: (p) => hasActions && p.revealed && !p.defeated && p.location === myPlayer.location && !p.cannotBeAttackedToday,
    grub: (side) => hasActions && (side === mySide || reachesAllGrubs),
  };
  function tapTarget(targetType, targetId) {
    const reachable = targetType === 'grub' ? attackable.grub(targetId) : attackable.predator(state.predators.find((p) => p.name === targetId));
    if (reachable) setPendingPick({ type: 'attack', step: 'dossier', playerId: currentPlayer.id, targetType, targetId });
    else onInspectTarget(targetType, targetId);
  }
  // Moves that play out on the table are worth being at the table for.
  const act = (action) => {
    setScreen(null);
    dispatch({ playerId: myPlayer.id, ...action });
  };

  if (pendingPick?.type === 'cardTarget') {
    return html`<div class="mp"><${MobileTargetPicker} state=${state} dispatch=${dispatch} pick=${pendingPick} onClose=${toTable} /></div>`;
  }
  if (myPlayer.pendingRevivalChoices) return html`<div class="mp"><${Revival} player=${myPlayer} dispatch=${dispatch} /></div>`;
  if (myPlayer.alive && myPlayer.pendingForcedRelocation) {
    return html`<div class="mp">
      <${MobileMove} state=${state} player=${myPlayer} playerNames=${playerNames} title="You were thrown out" sub="Pick where you land." onPick=${(destination) => act({ type: 'completeForcedRelocation', destination })} />
    </div>`;
  }

  const open = {
    move: () =>
      html`<${MobileMove}
        state=${state}
        player=${myPlayer}
        playerNames=${playerNames}
        title="Move to"
        sub=${screen.free ? 'This one is free. Tap a place.' : '1 action. Tap a place.'}
        onPick=${(destination) => act({ type: screen.free ? 'useFreeMoveGrant' : 'move', destination })}
        onBack=${toTable}
      />`,
    cards: () =>
      html`<${MobileCards} state=${state} dispatch=${dispatch} setPendingPick=${setPendingPick} player=${myPlayer} playerNames=${playerNames} tab=${tab} onTab=${setTab} onBack=${toTable} onPlayed=${toTable} />`,
    flock: () =>
      html`<${Flock}
        state=${state}
        me=${myPlayer}
        playerNames=${playerNames}
        onInspect=${onInspectTarget}
        onPlayer=${(id) => setScreen({ name: 'chicken', id, from: 'flock' })}
        onLog=${() => setScreen({ name: 'log' })}
        onHelp=${onShowHowToPlay}
        onEndGame=${onEndGame}
        onBack=${toTable}
      />`,
    chicken: () => {
      const player = state.players.find((p) => p.id === screen.id);
      const mine = player.id === myPlayer.id;
      return html`<${Chicken}
        player=${player}
        name=${mine ? 'Your chicken' : nameIn(playerNames)(player)}
        mine=${mine}
        specials=${mine && canAct && hasSpecialAbilities(state, player) && actionBarFactory()}
        onBack=${() => setScreen(screen.from ? { name: screen.from } : null)}
      />`;
    },
    weather: () => html`<${Weather} state=${state} player=${myPlayer} onBack=${toTable} />`,
    log: () => html`
      <${Screen} title="What happened so far" sub="Newest first" onBack=${() => setScreen({ name: 'flock' })}>
        <div class="mp-scroll mp-log">${recentLog.map((a, i) => html`<p key=${recentLog.length - i}>${formatLogEntry(a, playerNames)}</p>`)}</div>
      <//>
    `,
    eggs: () => html`
      <${Screen} title="Egg Exchange" sub="The snow lets you swap any time." onBack=${toTable}>
        <${EggSwap} state=${state} player=${myPlayer} withBonus=${false} onSwap=${(amount) => (amount > 0 ? act({ type: 'adHocEggExchange', amount }) : toTable())} />
      <//>
    `,
  }[screen?.name];
  if (open) return html`<div class="mp">${open()}</div>`;

  // Things worth a tap that aren't one of the usual actions.
  const boardEggs = state.boardEggs?.[myPlayer.location] ?? 0;
  const nudges = myPlayer.alive
    ? [
        overHandLimit(myPlayer) && { text: 'Too many bonus cards. Pick one to discard.', go: () => { setTab('bonus'); setScreen({ name: 'cards' }); } },
        myPlayer.pendingFreeMove && { text: 'You have a free move.', go: () => setScreen({ name: 'move', free: true }) },
        boardEggs > 0 && { text: `Pick up the egg lying here${boardEggs > 1 ? ` (${boardEggs} left)` : ''}.`, go: () => dispatch({ type: 'collectBoardEgg', playerId: myPlayer.id, location: myPlayer.location }) },
        activeWeatherName(state) === 'Snow' && state.phase === 3 && myPlayer.eggs > 0 && { text: 'Snow: swap eggs for food any time.', go: () => setScreen({ name: 'eggs' }) },
      ].filter(Boolean)
    : [];

  const controls = () => {
    if (!canAct) {
      return html`<${Watching} state=${state} player=${currentPlayer} me=${myPlayer} playerNames=${playerNames} lastLine=${recentLog.length > 0 && formatLogEntry(recentLog[0], playerNames)} />`;
    }
    if (myPlayer.pendingProductionReveal) return html`<div class="mp-reveal"><${ProductionReveal} player=${currentPlayer} dispatch=${dispatch} myPlayerId=${myPlayerId} /></div>`;
    return html`<${Actions} state=${state} dispatch=${dispatch} player=${currentPlayer} playerNames=${playerNames} setPendingPick=${setPendingPick} onMove=${() => setScreen({ name: 'move' })} />`;
  };

  return html`
    <div class="mp">
      <${Scene}
        state=${state}
        player=${myPlayer}
        playerNames=${playerNames}
        attackable=${attackable}
        onTarget=${tapTarget}
        onYou=${() => setScreen({ name: 'chicken', id: myPlayer.id })}
        badge=${canAct && hasSpecialAbilities(state, myPlayer)}
      >
        <div class="mp-top">
          <button type="button" class="mp-pill" aria-label="Weather" onClick=${() => setScreen({ name: 'weather' })}>
            <${Icon} name="sun" size=${18} color="#d9a34e" /><b>${state.season}, day ${state.day}</b><span>${weatherName}</span>
          </button>
          ${canAct && together && html`<${ReactButton} reactions=${reactions} />`}
          <button type="button" class="mp-pill" onClick=${() => setScreen({ name: 'flock' })}><${Icon} name="flock" /><b>${together ? 'Flock' : 'Table'}</b></button>
        </div>
        ${!myPlayer.alive && html`<p class="mp-out">You’re out for now. A teammate in the Coop can brood to bring you back.</p>`}
      <//>
      ${nudges.map((n) => html`<button key=${n.text} type="button" class="mp-nudge" onClick=${n.go}>${n.text}</button>`)}
      <${Stats} player=${myPlayer} extraAction=${canAct && currentPlayer.extraActionTokenAvailable && onUseExtraAction} />
      ${controls()}
      <div class="mp-bottom">
        <${Piles} player=${myPlayer} onOpen=${(name) => { setTab(name); setScreen({ name: 'cards' }); }} />
        ${canAct
          ? html`<button type="button" class=${`mp-end ${hasActions ? '' : 'is-done'}`} onClick=${onEndTurn}>
              <b>End turn</b><span>${hasActions ? `${plural(state.actionsRemainingThisTurn, 'action')} left` : 'no actions left'}</span>
            </button>`
          : html`<div class="mp-react"><${ReactionRow} reactions=${reactions} /></div>`}
      </div>
    </div>
  `;
}
