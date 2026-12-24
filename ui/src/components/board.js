import { html } from 'htm/preact';
import { findPredator, loadGrubCards, seasonCardList, OUTSIDE_LOCATIONS, getOwnAndBorrowedAbilities } from '../engine.js';
import { monogram, SEASON_COLORS } from '../cardVisuals.js';
import { chickenImagePath } from '../chickenArt.js';
import { predatorImagePath } from '../predatorArt.js';
import { grubImagePath } from '../grubArt.js';
import { cleanEffectText } from '../combatSteps.js';

// Muted painted steps (docs/design-handoff: painterly, 5c) — off the old
// saturated web hues, extended from the handoff's 4 to the full 6-player
// roster with two more tones in the same desaturated-jewel-tone family.
export const PLAYER_COLORS = ['#a8332a', '#2a6b91', '#3f7a48', '#6a4a6e', '#b8823f', '#4a7a6e'];

// Percentage anchors on the board art (native ~1155x912, same layout across
// all three difficulty-tier scans below). Pulled directly from the design
// mockup's current 4a/4b turns — NOT from turn 2b's "anchor coordinate
// table", which documents an earlier pass that 4a/4b were hand-tweaked past
// without updating 2b back (bonusDeck/bonusDiscard/grubDiscard/weatherTrack
// all drifted; the day track and the four predator slots below don't exist
// in 2b's table at all). Every on-board element is one `{ x, y }` positioned
// with left:x%; top:y%; transform:translate(-50%,-50%) — nothing
// re-measures on resize, and swapping in a higher-res scan of the same
// composition changes nothing but the image file.
// The five outer-plus-Coop entries carry w/h too — these are the painted
// ovals themselves (where player tokens land and the Move target you click
// sits), sized and positioned to match 4a/4b exactly.
// The board art's own aspect ratio (native ~1155x912) — matches
// `.board.board-photo`'s CSS `aspect-ratio`. Exported so mobile's
// place-focus zoom (mobilePlay.js) can compute pixel dimensions for an
// oversized render of this same board without duplicating the ratio.
export const BOARD_ASPECT_RATIO = 1155 / 912;

// Oval heights bumped +1 across all five (docs/design-handoff: painterly,
// 5c: "9.5%, up from 8.5%") — the new painted peg tokens are taller than
// the old 26-30px circles they replace, so every oval that can hold one
// needs the extra room, not just whichever happens to be occupied right
// now (a peg can land anywhere on a Move).
export const BOARD_ANCHORS = {
  bonusDeck: { x: 5, y: 10 },
  bonusDiscard: { x: 15.65, y: 10 },
  grubDiscard: { x: 95.2, y: 9.9 },
  goldenGables: { x: 22, y: 47, w: 15.5, h: 9.5 },
  badlands: { x: 65, y: 31, w: 15.5, h: 9.5 },
  grubsOutside: { x: 85.8, y: 42 },
  grubsInside: { x: 63.3, y: 50.2 },
  coop: { x: 59.7, y: 66.5, w: 17.5, h: 9 },
  hendredAcreWood: { x: 11, y: 87, w: 15.5, h: 9.5 },
  gritStones: { x: 88, y: 84, w: 15.5, h: 9.5 },
  weatherTrack: { x: 27.2, y: 89.9 },
};

// The location NAME banner is a separately-positioned small tag, not part
// of the oval — matching 4a/4b, where the two are independent elements
// (the oval sits over open ground; the banner sits just below/past its
// edge so it never covers the oval's own "dead space").
const BANNER_ANCHORS = {
  coop: { x: 59.7, y: 71.5 },
  goldenGables: { x: 22, y: 50.5 },
  hendredAcreWood: { x: 11, y: 90.5 },
  gritStones: { x: 88, y: 87.5 },
  badlands: { x: 65, y: 34.5 },
};

// Each predator-bearing location gets its own card slot, floating above
// (not nested inside) the location oval — matching 4a/4b, where the
// predator "book" card and the location marker are two separately
// positioned elements. Coop never hosts a predator, so it has no entry.
// w is the slot's own width (design's printed-slot width), not just x/y.
export const PREDATOR_ANCHORS = {
  'Golden Gables': { x: 22, y: 30.9, w: 12 },
  'Hendred Acre Wood': { x: 11, y: 71, w: 11.7 },
  'Grit Stones': { x: 88, y: 68, w: 11.7 },
  Badlands: { x: 65, y: 14.9, w: 11.7 },
};

// Width for each board-slot card, in cqw (percent of the board box's own
// width — .board.board-photo is container-type:size, so this is directly
// comparable to the design's own width% on the same box). Copied straight
// from the design's printed-slot widths, not guessed — this is what was
// making the on-board cards too wide before.
const BOARD_CARD_WIDTHS = {
  bonusDeck: 9.3,
  bonusDiscard: 9.3,
  grubDiscard: 8.7,
  grubsInside: 10.4,
  grubsOutside: 10.4,
  weatherTrack: 10.4,
};

// Minimum height (cqh) for the small deck/pile slots — a floor, not a
// fixed height: content-driven "auto" sizing still applies on top of it, so
// a card never gets forced shorter than its content needs, and the min
// itself shrinks proportionally as the board does since cqh is relative to
// the board's own rendered height, not a fixed pixel value.
// bonusDeck/bonusDiscard/grubDiscard sit near the top of the board (y≈10)
// and are centered on that anchor via translateY(-50%), so a height as
// tall as the grub piles' 20.9 pushed their top edge above y=0 and got
// clipped by the board's overflow:hidden — back to the design's own
// (shorter) heights for these three specifically.
const BOARD_CARD_MIN_HEIGHTS = {
  bonusDeck: 17.5,
  bonusDiscard: 17.5,
  grubDiscard: 16.7,
  grubsInside: 20.9,
  grubsOutside: 20.9,
};

// Day track — 7 cells, current day carries the weathervane token — laid
// across open ground at the bottom of the board, clear of the weather slot
// (which now sits to the left, matching 4a/4b's actual weatherTrack
// position above).
const DAY_TRACK_Y = 94.15;
const DAY_TRACK_XS = [36.0, 41.38, 46.76, 52.14, 57.52, 62.9, 68.28];

// Season key — a stacked SPRING/SUMMER/FALL legend just past the day
// track's last cell, same row (4a/4b).
const SEASON_KEY_ANCHOR = { x: 75.5, y: 94.15 };
const SEASON_ORDER = ['Spring', 'Summer', 'Fall'];

export const LOCATION_ANCHOR_KEY = {
  Coop: 'coop',
  'Golden Gables': 'goldenGables',
  Badlands: 'badlands',
  'Grit Stones': 'gritStones',
  'Hendred Acre Wood': 'hendredAcreWood',
};

function anchorStyle(anchor) {
  return { left: `${anchor.x}%`, top: `${anchor.y}%`, transform: 'translate(-50%,-50%)' };
}

// Mobile "place focus" (design mockup 7b): rather than cropping a second
// copy of the board image, render the same Board component at
// `zoomFactor`x its normal size and translate it inside a small
// overflow:hidden viewport so `anchor` ends up centered — the same
// technique the mockup's own markup uses (an oversized absolutely-
// positioned inner container, translated into place). Board itself is
// untouched; this only computes the numbers for the wrapper around it.
export function boardZoomFrame(anchor, viewport, zoomFactor) {
  const width = viewport.width * zoomFactor;
  const height = width / BOARD_ASPECT_RATIO;
  const left = -((anchor.x / 100) * width - viewport.width / 2);
  const top = -((anchor.y / 100) * height - viewport.height / 2);
  return { width, height, left, top };
}

function slotStyle(anchorKey) {
  const minHeight = BOARD_CARD_MIN_HEIGHTS[anchorKey];
  return {
    ...anchorStyle(BOARD_ANCHORS[anchorKey]),
    width: `${BOARD_CARD_WIDTHS[anchorKey]}cqw`,
    ...(minHeight != null ? { minHeight: `${minHeight}cqh` } : {}),
  };
}

// Difficulty 1-3 → lighthearted, 4-6 → normal, 7-8 → dark and gloomy. Same
// village/river/mountain composition across all three scans (only mood and
// lighting change), so the BOARD_ANCHORS table above needs no per-tier
// variant — just the image file swaps.
export function boardImageForDifficulty(difficulty) {
  if (difficulty <= 3) return 'assets/boards/board-light.jpg';
  if (difficulty <= 6) return 'assets/boards/board-normal.jpg';
  return 'assets/boards/board-dark.jpg';
}

export function playerColor(state, playerId) {
  return PLAYER_COLORS[state.turnOrder.indexOf(playerId) % PLAYER_COLORS.length];
}

function activeWeatherCard(state) {
  const active = state.weather.active;
  if (!active) return null;
  const cards = seasonCardList(active.season.toLowerCase(), state.config.eggspansion);
  return cards[active.cardIndex] ?? null;
}

// Painted peg card (docs/design-handoff: painterly, 5c) — replaces the old
// 26-30px circular .token, too small to read at desktop. A .paper backdrop
// (::before, styles.css) behind a portrait circle with its own .grain
// overlay, and the name on a painted strip (::before again) in the
// player's color. Falls back to initials, same onError pattern as every
// other art slot in this codebase, if the chicken's art file 404s.
function PlayerTokens({ state, location, playerNames }) {
  const here = state.players.filter((p) => p.alive && p.location === location);
  return html`
    <div class="tokens">
      ${here.map((p) => {
        const name = playerNames?.[p.id] ?? p.id;
        const art = chickenImagePath(p.chickenName, p.stage);
        return html`
          <span class="peg" key=${p.id} title=${name} data-spot=${`chicken:${p.id}`}>
            <span class="peg-portrait">
              <span class="monogram">${name.slice(0, 2)}</span>
              ${art && html`<img class="peg-portrait-img" src=${art} alt=${name} onError=${(e) => { e.currentTarget.style.display = 'none'; }} />`}
            </span>
            <span class="peg-name" style=${{ background: playerColor(state, p.id) }}>${name}</span>
          </span>
        `;
      })}
    </div>
  `;
}

// The full rules for the predator card being pointed at. A printed effect
// runs to 160 characters, which can't be read at the card's own size, so the
// card shows the art and numbers and this carries the text. Touch devices
// have no hover; tapping the card opens the dossier with the same text.
function PredatorRules({ predator, side }) {
  const data = findPredator(predator.name);
  const stageData = data.stages.find((s) => s.stage === predator.stage);
  return html`
    <div class=${`predator-rules side-${side}`}>
      <div class="predator-rules-name">${predator.name}</div>
      <div class="predator-rules-species">${data.species} · Stage ${predator.stage}${predator.isBoss ? ' · Boss' : ''}</div>
      ${!predator.defeated &&
      html`
        <div class="predator-rules-line"><b>Return attack:</b> ${stageData?.returnAttack ?? '?'}</div>
        ${stageData?.effect && html`<div class="predator-rules-line"><b>Effect:</b> ${cleanEffectText(stageData.effect)}</div>`}
      `}
      <div class="predator-rules-line"><b>Loot:</b> ${data.lootDrop ?? '—'}</div>
    </div>
  `;
}

// One frame, one optional art layer (design mockup turn 3 — "card
// anatomy"): a colour band for the card's kind, a monogram plate standing
// in for real art, and the card's numbers.
function PredatorCard({ predator, clickable, onSelect }) {
  if (!predator.revealed) {
    return html`
      <div class="card-plate kind-predator hidden">
        <div class="card-plate-header"><span>PREDATOR</span></div>
        <div class="card-plate-art"><span class="monogram">?</span></div>
        <div class="card-plate-body"><div class="ref-text">Face-down Boss</div></div>
      </div>
    `;
  }
  const data = findPredator(predator.name);
  const stageData = data.stages.find((s) => s.stage === predator.stage);
  return html`
    <div
      class=${`card-plate kind-predator ${predator.defeated ? 'defeated' : ''} ${clickable ? 'clickable' : ''}`}
      onClick=${clickable ? onSelect : undefined}
    >
      <div class="card-plate-header">
        <span>STAGE ${predator.stage}</span>
        <span class="card-plate-hp">♥ ${predator.health}/${predator.maxHealth}</span>
      </div>
      <div class="card-plate-art">
        <span class="monogram">${monogram(predator.name)}</span>
        ${predatorImagePath(predator.name, predator.stage) &&
        html`<img
          class="card-plate-portrait-img"
          src=${predatorImagePath(predator.name, predator.stage)}
          alt=${predator.name}
          onError=${(e) => { e.currentTarget.style.display = 'none'; }}
        />`}
      </div>
      <div class="card-plate-body">
        <div class="card-plate-name">${predator.isBoss ? '👑 ' : ''}${predator.name}</div>
        <div class="health-bar"><div class="health-fill" style=${{ width: `${(predator.health / predator.maxHealth) * 100}%` }}></div></div>
        ${predator.defeated
          ? html`<div class="ref-text loot">Defeated</div>`
          : html`<div class="ref-text">Return attack ${stageData?.returnAttack ?? '?'}${stageData?.effect ? ' + effect' : ''}</div>`}
      </div>
    </div>
  `;
}

// The painted oval itself — where tokens sit and what you click to move
// there. Shape and position are independent of the name banner (see
// LocationBanner below), matching 4a/4b's structure.
function LocationOval({ name, anchor, state, dispatch, pendingPick, setPendingPick, playerNames, hereLocation }) {
  const pickingMove = pendingPick?.type === 'move';
  const isHere = hereLocation === name;

  function move() {
    dispatch({ type: 'move', playerId: pendingPick.playerId, destination: name });
    setPendingPick(null);
  }

  return html`
    <div
      class=${`loc-oval ${isHere ? 'is-here' : ''} ${pickingMove ? 'is-target' : ''}`}
      style=${{ ...anchorStyle(anchor), width: `${anchor.w}%`, height: `${anchor.h}%` }}
      data-spot=${`place:${name}`}
      onClick=${pickingMove ? move : undefined}
    >
      <${PlayerTokens} state=${state} location=${name} playerNames=${playerNames} />
    </div>
  `;
}

// A small read-only name tag, positioned near (not on top of) its oval.
function LocationBanner({ name, anchor, hereLocation }) {
  return html`
    <div class="loc-banner" style=${anchorStyle(anchor)}>
      <span>${name}</span>
      ${hereLocation === name && html`<span class="here-badge">YOU ARE HERE</span>`}
    </div>
  `;
}

// A predator's card floats above its location's oval as its own
// independently-anchored slot (design mockup turns 4a/4b), rather than
// nesting inside the location box — see PREDATOR_ANCHORS above.
function PredatorSlot({ location, anchor, state, dispatch, pendingPick, setPendingPick, onInspectTarget }) {
  const predator = state.predators.find((p) => p.location === location);
  if (!predator) return null;

  const pickingAttackTarget =
    (pendingPick?.type === 'attack' || pendingPick?.type === 'attackWithCompanion') && pendingPick.step === 'target';
  const pickingCardTarget = pendingPick?.type === 'cardTarget' && pendingPick.step === 'target';
  const actingPlayer = pickingAttackTarget ? state.players.find((p) => p.id === pendingPick.playerId) : null;
  // The base Attack action (unlike ranged loot such as Arrow Pack, which
  // uses the separate cardTarget flow) requires being at the Predator's
  // location — mirrors actions.ts's own check, so the board never
  // highlights a target the engine would then reject.
  const attackTargetReachable = !pickingAttackTarget || (predator.location === actingPlayer?.location && !predator.cannotBeAttackedToday);

  function selectPredator() {
    if (pickingCardTarget) {
      dispatch({
        type: pendingPick.actionType,
        playerId: pendingPick.playerId,
        [pendingPick.handIndexField]: pendingPick.handIndex,
        ...pendingPick.extraParams,
        targetType: 'predator',
        targetId: predator.name,
      });
      setPendingPick(null);
      return;
    }
    // A plain Attack opens the dossier (design mockup 6a) — it's the
    // confirm step itself, no separate strength screen after it.
    // attackWithCompanion keeps the existing inline strength picker
    // (actionBar.js), out of scope for the dossier this pass. Either way,
    // an unreachable target (wrong location) falls through to a read-only
    // inspect instead of arming something the engine would reject.
    if (pickingAttackTarget && attackTargetReachable) {
      setPendingPick({ ...pendingPick, step: pendingPick.type === 'attack' ? 'dossier' : 'strength', targetType: 'predator', targetId: predator.name });
      return;
    }
    onInspectTarget('predator', predator.name);
  }

  return html`
    <div class="board-slot predator-slot" data-spot=${`foe:${predator.name}`} style=${{ ...anchorStyle(anchor), width: `${anchor.w}cqw` }}>
      <${PredatorCard} predator=${predator} clickable=${predator.revealed && !predator.defeated} onSelect=${selectPredator} />
      ${predator.revealed && html`<${PredatorRules} predator=${predator} side=${anchor.x < 50 ? 'right' : 'left'} />`}
    </div>
  `;
}

function DayTrack({ day }) {
  return html`
    <div class="day-track">
      ${DAY_TRACK_XS.map(
        (x, i) => html`
          <div key=${i + 1} class=${`day-cell ${day === i + 1 ? 'is-current' : ''}`} style=${{ left: `${x}%`, top: `${DAY_TRACK_Y}%`, transform: 'translate(-50%,-50%)' }}>
            ${day === i + 1 ? html`<span class="day-token">${i + 1}</span>` : html`<span class="day-num">${i + 1}</span>`}
          </div>
        `,
      )}
    </div>
  `;
}

function SeasonKey({ season }) {
  return html`
    <div class="season-key" style=${anchorStyle(SEASON_KEY_ANCHOR)}>
      ${SEASON_ORDER.map(
        (s) =>
          html`<span key=${s} class=${`season-key-pill season-${s.toLowerCase()} ${s === season ? 'is-active' : ''}`}>${s.toUpperCase()}</span>`,
      )}
    </div>
  `;
}

function GrubDeckBadge({ side, deckSide, state, dispatch, pendingPick, setPendingPick, onInspectTarget }) {
  const pickingAttackTarget =
    (pendingPick?.type === 'attack' || pendingPick?.type === 'attackWithCompanion') && pendingPick.step === 'target';
  const pickingCardTarget = pendingPick?.type === 'cardTarget' && pendingPick.step === 'target';
  const card = deckSide.faceUp ? loadGrubCards()[deckSide.faceUp.cardId] : null;

  // The base Attack action requires being on the matching side (Coop ->
  // inside, everywhere else -> outside) — mirrors actions.ts's own check —
  // unless the player holds Informant Network (Shellock Holmes S2), which
  // lifts that requirement entirely.
  const actingPlayer = pickingAttackTarget ? state.players.find((p) => p.id === pendingPick.playerId) : null;
  const playerSide = actingPlayer ? (actingPlayer.location === 'Coop' ? 'inside' : 'outside') : null;
  const mayAttackAnyLocation = actingPlayer ? getOwnAndBorrowedAbilities(actingPlayer).some((a) => a.mayAttackGrubsFromAnyLocation) : false;
  const attackTargetReachable = !pickingAttackTarget || mayAttackAnyLocation || side === playerSide;
  const clickable = !!card;

  function select() {
    if (pickingCardTarget) {
      dispatch({
        type: pendingPick.actionType,
        playerId: pendingPick.playerId,
        [pendingPick.handIndexField]: pendingPick.handIndex,
        ...pendingPick.extraParams,
        targetType: 'grub',
        targetId: side,
      });
      setPendingPick(null);
      return;
    }
    // Same generalized dossier flow as PredatorSlot (design mockup 6a):
    // a plain Attack opens it as the confirm step; attackWithCompanion
    // keeps the existing inline strength picker; anything unreachable or
    // unarmed falls to a read-only inspect.
    if (pickingAttackTarget && attackTargetReachable) {
      setPendingPick({ ...pendingPick, step: pendingPick.type === 'attack' ? 'dossier' : 'strength', targetType: 'grub', targetId: side });
      return;
    }
    onInspectTarget('grub', side);
  }

  return html`
    <div class=${`card-plate kind-grub ${clickable ? 'clickable' : ''}`} onClick=${clickable ? select : undefined}>
      <div class="card-plate-header">
        <span>${side === 'inside' ? 'INSIDE GRUB' : 'OUTSIDE GRUB'}</span>
        ${card && html`<span>${deckSide.faceUp.currentHealth}/${card.health}</span>`}
      </div>
      <div class="card-plate-art">
        <span class="monogram">${card ? monogram(card.name) : '—'}</span>
        ${card &&
        grubImagePath(card.name) &&
        html`<img
          class="card-plate-portrait-img"
          src=${grubImagePath(card.name)}
          alt=${card.name}
          onError=${(e) => { e.currentTarget.style.display = 'none'; }}
        />`}
      </div>
      <div class="card-plate-body">
        ${card ? html`<div class="card-plate-name">${card.name ?? 'Unnamed Grub'}</div>` : html`<div class="ref-text">empty</div>`}
        ${card && html`<div class="ref-text grub-reward-text">Reward: ${card.reward ?? '—'}</div>`}
        <div class="ref-text">Draw ${deckSide.drawPile.length} · Disc ${deckSide.discard.length}</div>
      </div>
    </div>
  `;
}

// Where tableMoves.js walks a token from place to place. Always empty as far
// as this component knows; it belongs to the board so that a token on the
// move keeps the board's own sizing and edges.
export function WalkingGround() {
  return html`<div class="walking-ground" data-walking-ground aria-hidden="true"></div>`;
}

export function Board({ state, dispatch, pendingPick, setPendingPick, playerNames, hereLocation, onInspectTarget }) {
  const weatherCard = activeWeatherCard(state);
  const locations = ['Coop', ...OUTSIDE_LOCATIONS];
  const grubDiscardCount = state.grubDecks.inside.discard.length + state.grubDecks.outside.discard.length;

  return html`
    <div class="board board-photo" data-spot="board">
      <img class="board-img" src=${boardImageForDifficulty(state.config.difficulty)} alt="Flock Together board" />
      <div class="board-scrim"></div>

      <${DayTrack} day=${state.day} />
      <${SeasonKey} season=${state.season} />

      <div class="board-locations">
        ${locations.map(
          (loc) =>
            html`<${LocationOval}
              key=${loc}
              name=${loc}
              anchor=${BOARD_ANCHORS[LOCATION_ANCHOR_KEY[loc]]}
              state=${state}
              dispatch=${dispatch}
              pendingPick=${pendingPick}
              setPendingPick=${setPendingPick}
              playerNames=${playerNames}
              hereLocation=${hereLocation}
            />`,
        )}
        ${locations.map(
          (loc) =>
            html`<${LocationBanner} key=${loc} name=${loc} anchor=${BANNER_ANCHORS[LOCATION_ANCHOR_KEY[loc]]} hereLocation=${hereLocation} />`,
        )}
      </div>

      ${Object.keys(PREDATOR_ANCHORS).map(
        (loc) =>
          html`<${PredatorSlot}
            key=${loc}
            location=${loc}
            anchor=${PREDATOR_ANCHORS[loc]}
            state=${state}
            dispatch=${dispatch}
            pendingPick=${pendingPick}
            setPendingPick=${setPendingPick}
            onInspectTarget=${onInspectTarget}
          />`,
      )}

      <div class="board-slot" data-spot="bonusDeck" style=${slotStyle('bonusDeck')}>
        <div class="card-plate kind-bonus">
          <div class="card-plate-header"><span>BONUS</span></div>
          <div class="card-plate-art"><span class="monogram">${state.bonusDeck.drawPile.length}</span></div>
          <div class="card-plate-body"><div class="ref-text">face down</div></div>
        </div>
      </div>
      <div class="board-slot" data-spot="bonusDiscard" style=${slotStyle('bonusDiscard')} title="Bonus discard pile">
        <div class="card-plate kind-empty">
          <span class="card-plate-count">${state.bonusDeck.discard.length}</span>
        </div>
      </div>
      <div class="board-slot" data-spot="grubDiscard" style=${slotStyle('grubDiscard')} title="Grub discard pile">
        <div class="card-plate kind-empty kind-grub-empty">
          <span class="card-plate-count">${grubDiscardCount}</span>
        </div>
      </div>

      <div class="board-slot" data-spot="grub:inside" style=${slotStyle('grubsInside')}>
        <${GrubDeckBadge}
          side="inside"
          deckSide=${state.grubDecks.inside}
          state=${state}
          dispatch=${dispatch}
          pendingPick=${pendingPick}
          setPendingPick=${setPendingPick}
          onInspectTarget=${onInspectTarget}
        />
      </div>
      <div class="board-slot" data-spot="grub:outside" style=${slotStyle('grubsOutside')}>
        <${GrubDeckBadge}
          side="outside"
          deckSide=${state.grubDecks.outside}
          state=${state}
          dispatch=${dispatch}
          pendingPick=${pendingPick}
          setPendingPick=${setPendingPick}
          onInspectTarget=${onInspectTarget}
        />
      </div>

      <div class="board-slot" style=${slotStyle('weatherTrack')}>
        <div class="card-plate kind-weather">
          <div class="card-plate-stripe" style=${{ background: SEASON_COLORS[state.season] ?? 'var(--gs-ochre)' }}></div>
          <div class="card-plate-body">
            ${weatherCard
              ? html`
                  <div class="weather-name">${(weatherCard.name ?? 'Unnamed weather').toUpperCase()}</div>
                  <div class="weather-tag">${state.season.toUpperCase()} · DAY ${state.day}</div>
                  <div class="ref-text card-effect-text">${weatherCard.effect ?? ''}</div>
                `
              : html`
                  <div class="weather-name">NO WEATHER</div>
                  <div class="weather-tag">${state.season.toUpperCase()} · DAY ${state.day}</div>
                `}
          </div>
        </div>
      </div>
      <${WalkingGround} />
    </div>
  `;
}
