// "It's your turn", said four ways: a banner and a sound when it starts, a
// glowing edge for as long as it lasts, and the browser tab's title for
// anyone looking at something else. None of it blocks a tap. Styles are in
// ui/table.css.
import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { playSound, useEffects } from '../effects.js';
import { turnId } from '../moments.js';
import { isMyTurn } from '../turnCue.js';
import { useMotion } from './opening.js';

const BANNER_MS = 1900;
const TITLE = 'Flock Together';

// `ready` is false while something else has the player's attention (a scene,
// the day-end panel). The cue waits for it rather than playing underneath.
export function TurnCue({ state, myPlayerId, ready }) {
  const { sound } = useEffects();
  const { still, factor } = useMotion();
  const turn = isMyTurn(state, myPlayerId) ? turnId(state) : null;
  // Remembered, so an End Turn that fails to save and is taken back doesn't
  // announce the same turn twice.
  const announcedRef = useRef(null);
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    if (!turn || !ready || announcedRef.current === turn) return;
    announcedRef.current = turn;
    playSound('yourTurn');
    // Android only, and refused until the page has been touched.
    if (sound && navigator.userActivation?.hasBeenActive) navigator.vibrate?.([60, 70, 60]);
    setBanner(turn);
  }, [turn, ready]);

  useEffect(() => {
    if (!banner) return undefined;
    const timer = setTimeout(() => setBanner(null), BANNER_MS * factor);
    return () => clearTimeout(timer);
  }, [banner]);

  useEffect(() => {
    document.title = turn ? `Your turn! · ${TITLE}` : TITLE;
    return () => { document.title = TITLE; };
  }, [turn]);

  if (!turn) return null;
  return html`
    <div class=${`turn-edge ${still ? 'is-still' : ''}`} aria-hidden="true"></div>
    <div role="status">
      ${banner === turn &&
      ready &&
      html`<div class=${`turn-banner ${still ? 'is-still' : ''}`} style=${{ '--length': `${BANNER_MS * factor}ms` }}>
        <div class="turn-banner-ribbon">
          <span class="turn-banner-title">Your turn!</span>
          <span class="turn-banner-sub">${state.season} · Day ${state.day}</span>
        </div>
      </div>`}
    </div>
  `;
}
