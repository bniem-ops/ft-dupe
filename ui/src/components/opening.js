// The moving pieces shared by every screen before the board: the loading
// egg, the painted village behind the menus, and the barn doors between the
// lobby and the draft. Styles live in ui/opening.css. Durations there are
// multiplied by --pace, so the sound/speed buttons cover these screens too.
import { html } from 'htm/preact';
import { useEffect, useMemo, useReducer, useRef } from 'preact/hooks';
import { useEffects, playSound } from '../effects.js';

const DOOR_CLOSE_MS = 520;
const DOOR_OPEN_MS = 760;

// `still` covers both the player's own "Off" setting and the device-wide
// reduced-motion one: every screen works the same, nothing moves.
export function useMotion() {
  const { factor } = useEffects();
  const still = factor === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { still, factor: still ? 1 : factor };
}

// Plays a sound when a synced number goes up (a friend arrives, readies up,
// locks in), but not for whatever was already true when the screen opened.
export function useSoundOnIncrease(count, name) {
  const previous = useRef(count);
  useEffect(() => {
    if (count > previous.current) playSound(name);
    previous.current = count;
  }, [count]);
}

// The egg's shape and shading are symbols in index.html, shared with the
// loading screen that shows before any of this code has arrived. Two kinds on
// purpose: smooth cream eggs are the ones you collect and trade, matte ones
// stand for the players and their birds.
export function Egg({ color, state = 'whole', matte = false }) {
  const half = (side) => html`<svg class=${`egg-half egg-${side}`} viewBox="0 0 100 130"><use href=${matte ? '#egg-matte' : '#egg'} /></svg>`;
  return html`
    <span class=${`egg is-${state}`} style=${color ? { color } : undefined} aria-hidden="true">
      ${half('bottom')}${half('top')}
      ${state !== 'whole' &&
      html`<svg class="egg-crack" viewBox="0 0 100 130"><path d="M2 66L18 56L32 71L46 55L60 72L74 57L86 69L98 60M32 71L36 82M46 55L43 44L49 36M74 57L79 47" /></svg>`}
    </span>
  `;
}

// A player's own color as a natural shell, in the same order as PLAYER_COLORS
// in board.js.
const SHELL_COLORS = ['#a4604f', '#6b8794', '#7d8a66', '#806c7c', '#c09a62', '#7f9a90'];

// A player before they have a bird: their egg in a nest, or an empty nest.
export function Nest({ seat, empty = false }) {
  return html`
    <span class=${`nest ${empty ? 'is-empty' : ''}`} aria-hidden="true">
      ${!empty && html`<${Egg} matte color=${SHELL_COLORS[seat % SHELL_COLORS.length]} />`}
      <svg class="nest-twigs" viewBox="0 0 100 60"><use href="#nest" /></svg>
    </span>
  `;
}

export function Loading({ text }) {
  return html`
    <div class="loading-screen" role="status">
      <${Egg} matte />
      <div class="loading-shadow"></div>
      <div class="entry-wordmark">Flock Together</div>
      <div class="loading-text">${text}</div>
    </div>
  `;
}

export function Village() {
  const motes = useMemo(
    () =>
      Array.from({ length: 14 }, () => ({
        left: `${Math.random() * 100}%`,
        top: `${35 + Math.random() * 60}%`,
        animationDuration: `${7 + Math.random() * 8}s`,
        animationDelay: `${-Math.random() * 15}s`,
      })),
    [],
  );
  return html`
    <div class="village" aria-hidden="true">
      <div class="village-ground"></div>
      <div class="village-shade"></div>
      ${motes.map((style, i) => html`<span key=${i} class="village-mote" style=${style}></span>`)}
    </div>
  `;
}

// Holds the old screen in place while the doors swing shut in front of it,
// then swaps to the new one behind them. Only lobby/solo setup -> draft gets
// doors; every other change is immediate, including one that arrives while
// they're still closing.
export function useBarnDoors(screen) {
  const { still, factor } = useMotion();
  const [, rerender] = useReducer((n) => n + 1, 0);
  const current = useRef({ shown: screen, doors: null }).current;
  if (screen !== current.shown) {
    const wantsDoors = screen === 'chickenDraft' && (current.shown === 'lobby' || current.shown === 'soloSetup');
    if (wantsDoors && !still) {
      current.doors = 'closing';
    } else {
      current.shown = screen;
      current.doors = null;
    }
  }
  const { doors } = current;
  useEffect(() => {
    if (!doors) return undefined;
    playSound(doors === 'closing' ? 'doorShut' : 'doorOpen');
    const timer = setTimeout(
      () => {
        if (doors === 'closing') current.shown = 'chickenDraft';
        current.doors = doors === 'closing' ? 'opening' : null;
        rerender();
      },
      (doors === 'closing' ? DOOR_CLOSE_MS : DOOR_OPEN_MS) * factor,
    );
    return () => clearTimeout(timer);
  }, [doors]);
  return current;
}

export function BarnDoors({ phase }) {
  return html`
    <div class=${`barn-doors is-${phase}`} aria-hidden="true">
      <div class="barn-door is-left"></div>
      <div class="barn-door is-right"></div>
    </div>
  `;
}
