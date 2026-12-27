// The strip along the top on a computer: the season and day, everyone at the
// table in turn order with their numbers, and the game's own buttons.
import { html } from 'htm/preact';
import { useState } from 'preact/hooks';
import { useShownPlayer } from '../shownCounts.js';
import { currentPlayerId } from '../turnCue.js';
import { playerColor } from './board.js';
import { Icon } from './icons.js';
import { EffectsControls } from './effectsControls.js';
import { Teammate } from './playerPanel.js';

const DAYS = [1, 2, 3, 4, 5, 6, 7];

// `mine` has its own bowls and hearts in the left column, which is where
// pieces should land, so only the others are marked for tableMoves.js.
function Seat({ player, name, color, note, isTurn, mine, isOpen, onClick }) {
  const shown = useShownPlayer(player);
  const spot = (what) => (mine ? undefined : `${what}:${player.id}`);
  return html`
    <button
      type="button"
      class=${`seat ${isTurn ? 'is-turn' : ''} ${isOpen ? 'is-open' : ''} ${player.alive ? '' : 'is-out'}`}
      aria-expanded=${mine ? undefined : isOpen}
      title=${mine ? undefined : `Look at ${name}’s chicken`}
      disabled=${mine}
      onClick=${onClick}
    >
      <span class="seat-face" style=${{ background: color }}>${name.slice(0, 2)}</span>
      <span class="seat-text">
        <span class="seat-name"><b>${name}</b> <i>${note}</i></span>
        <span class="seat-counts">
          <span data-spot=${spot('hearts')} aria-label="Hearts"><${Icon} name="heart" size=${13} color="#d8574c" />${shown.health}/${player.maxHealth}</span>
          <span data-spot=${spot('food')} aria-label="Food"><${Icon} name="food" size=${14} color="var(--gs-ochre)" />${shown.food}</span>
          <span data-spot=${spot('eggs')} aria-label="Eggs"><${Icon} name="egg" size=${14} />${shown.eggs}</span>
        </span>
      </span>
    </button>
  `;
}

export function TopBar({ state, myPlayerId, playerNames, reactButton, tableView, onTableView, onHowToPlay, onEndGame }) {
  const [openId, setOpenId] = useState(null);
  const seats = state.turnOrder.map((id) => state.players.find((p) => p.id === id));
  const turnId = currentPlayerId(state);
  const living = seats.filter((p) => p.alive);
  const next = living.length > 1 ? living[(living.findIndex((p) => p.id === turnId) + 1) % living.length] : null;
  const nameOf = (p) => playerNames[p.id] ?? p.id;
  const noteFor = (p) => {
    if (!p.alive) return 'out';
    if (p.id === turnId) return p.id === myPlayerId ? 'your turn' : 'playing';
    return p === next ? 'next' : '';
  };
  const open = seats.find((p) => p.id === openId);

  return html`
    <div class="gs-topbar">
      <span class="gs-title">Flock Together</span>
      <div class="gs-when">
        <span class="gs-when-words"><b class=${`is-${state.season.toLowerCase()}`}>${state.season}</b>Day ${state.day} · Phase ${state.phase}</span>
        <span class="gs-days" aria-hidden="true">${DAYS.map((d) => html`<span key=${d} class=${d === state.day ? 'is-today' : ''}>${d}</span>`)}</span>
      </div>
      <div class=${`gs-seats ${seats.length > 4 ? 'is-many' : ''}`}>
        ${seats.map(
          (p) => html`
            <span class="seat-place" key=${p.id}>
              <${Seat}
                player=${p}
                name=${nameOf(p)}
                color=${playerColor(state, p.id)}
                note=${noteFor(p)}
                isTurn=${p.id === turnId}
                mine=${p.id === myPlayerId}
                isOpen=${p.id === openId}
                onClick=${() => setOpenId(p.id === openId ? null : p.id)}
              />
              ${open === p && html`<${Teammate} player=${p} state=${state} displayName=${nameOf(p)} onClose=${() => setOpenId(null)} />`}
            </span>
          `,
        )}
      </div>
      <div class="gs-buttons">
        ${reactButton}
        <${EffectsControls} />
        <button type="button" class="howto-icon-btn" title="How to Play" aria-label="How to Play" onClick=${onHowToPlay}><${Icon} name="help" size=${18} /></button>
        <button type="button" class="table-view-toggle" aria-pressed=${tableView} title=${tableView ? 'Show the left side again' : 'Show only the board'} onClick=${onTableView}>
          <${Icon} name="expand" size=${16} /><span>${tableView ? 'Exit table view' : 'Table view'}</span>
        </button>
        <button type="button" class="table-view-toggle" onClick=${onEndGame}>End game</button>
      </div>
    </div>
  `;
}
