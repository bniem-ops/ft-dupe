// Quick reactions between players: a button to send one, and the bubbles that
// float up on everyone's screen. They never touch the game itself (see
// remoteSession.sendReaction). Styles are in ui/table.css.
import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { playSound } from '../effects.js';
import { REACTIONS, findReaction, newReactions } from '../reactions.js';
import { remoteSession } from '../remoteSession.js';
import { chickenImagePath } from '../chickenArt.js';
import { monogram } from '../cardVisuals.js';
import { playerColor } from './board.js';
import { useMotion } from './opening.js';
import { Icon } from './icons.js';
import { ReactionEgg } from './reactionEgg.js';

const BUBBLE_MS = 3200;
const MOST_BUBBLES = 6;
// Keeps one excited player from filling the screen, or the database.
const REST_MS = 1200;

export function useReactions(code, myPlayerId) {
  const [bubbles, setBubbles] = useState([]);
  const [resting, setResting] = useState(false);
  const seenRef = useRef(null);

  function show(reaction) {
    // Spread across the screen so two at once don't hide each other.
    const lane = Math.random() * 2 - 1;
    setBubbles((current) => [...current, { ...reaction, lane }].slice(-MOST_BUBBLES));
    playSound(findReaction(reaction.key).sound);
    setTimeout(() => setBubbles((current) => current.filter((b) => b.id !== reaction.id)), BUBBLE_MS);
  }

  useEffect(() => {
    if (!code || !myPlayerId) return undefined;
    seenRef.current = null;
    return remoteSession.subscribeReactions(code, (latest) => {
      const seen = seenRef.current;
      const mine = seen?.[myPlayerId];
      seenRef.current = Object.fromEntries(Object.entries(latest).map(([id, r]) => [id, r?.id]));
      // Mine were shown when I tapped, before the database had heard.
      if (mine) seenRef.current[myPlayerId] = mine;
      // The first answer is whatever was sent before this device arrived.
      // Nobody needs yesterday's applause.
      if (seen) newReactions(seen, latest).filter((r) => r.playerId !== myPlayerId).forEach(show);
    });
  }, [code, myPlayerId]);

  function send(key) {
    if (resting) return;
    const reaction = { key, id: Math.random().toString(36).slice(2, 12) };
    show({ ...reaction, playerId: myPlayerId });
    setResting(true);
    setTimeout(() => setResting(false), REST_MS);
    // Not worth an error message: nothing in the game depends on it.
    remoteSession.sendReaction(code, myPlayerId, reaction).catch(() => {});
  }

  return { bubbles, resting, send };
}

export function ReactionRow({ reactions, floating = false, onSent }) {
  return html`
    <div class=${`reaction-row ${floating ? 'is-floating' : ''}`} role="group" aria-label="Send a reaction">
      ${REACTIONS.map(
        (r) => html`
          <button
            key=${r.key}
            type="button"
            class="reaction-choice"
            title=${r.text}
            aria-label=${r.text}
            disabled=${reactions.resting}
            onClick=${() => {
              reactions.send(r.key);
              onSent?.();
            }}
          >
            <${ReactionEgg} name=${r.key} />
          </button>
        `,
      )}
    </div>
  `;
}

export function ReactButton({ reactions }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => !rootRef.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return html`
    <div class="react-button" ref=${rootRef}>
      <button type="button" class="react-toggle" title="React" aria-label="React" aria-expanded=${open} onClick=${() => setOpen((v) => !v)}>
        <${Icon} name="react" size=${18} /><span class="react-toggle-word">React</span>
      </button>
      ${open && html`<${ReactionRow} reactions=${reactions} onSent=${() => setOpen(false)} />`}
    </div>
  `;
}

export function ReactionBubbles({ bubbles, state, playerNames, low }) {
  const { still } = useMotion();
  return html`
    <div class=${`reaction-layer ${still ? 'is-still' : ''} ${low ? 'is-low' : ''}`} role="log" aria-live="polite">
      ${bubbles.map((b) => {
        const player = state.players.find((p) => p.id === b.playerId);
        if (!player) return null;
        const { text } = findReaction(b.key);
        const name = playerNames[b.playerId] ?? b.playerId;
        return html`
          <div key=${b.id} class="reaction-bubble" style=${{ '--lane': b.lane, '--life': `${BUBBLE_MS}ms`, '--seat': playerColor(state, b.playerId) }}>
            <span class="reaction-bird">
              <span>${monogram(player.chickenName)}</span>
              <img src=${chickenImagePath(player.chickenName, player.stage)} alt="" onError=${(e) => { e.currentTarget.style.display = 'none'; }} />
            </span>
            <span class="reaction-words"><b>${name}</b>${text}</span>
            <span class="reaction-icon"><${ReactionEgg} name=${b.key} size=${40} /></span>
          </div>
        `;
      })}
    </div>
  `;
}
