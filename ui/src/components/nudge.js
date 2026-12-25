// A small note saying why something didn't happen, right above whatever was
// just pressed. It goes away by itself, or with the next press.
// A note without a place (`at` is null) is about something bigger, like a
// failed save: it sits low on the screen and waits to be read.
import { html } from 'htm/preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';

const READ_MS = 5000;
const MARGIN = 10;
const WIDEST_BUTTON = 340; // anything bigger, and the note goes where the finger was

let lastPress = null;
window.addEventListener(
  'click',
  (e) => {
    const r = e.target.closest?.('button')?.getBoundingClientRect();
    // Enter or Space on a focused button is a click with no position.
    if (r && (e.detail === 0 || r.width <= WIDEST_BUTTON)) lastPress = { x: r.left + r.width / 2, top: r.top, bottom: r.bottom };
    else lastPress = { x: e.clientX, top: e.clientY - 12, bottom: e.clientY + 12 };
  },
  true,
);
export const wherePressed = () => lastPress;

export function Nudge({ text, at, onClose }) {
  const ref = useRef(null);
  const [place, setPlace] = useState(null);
  useLayoutEffect(() => {
    if (!at) return;
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const left = Math.min(Math.max(at.x - w / 2, MARGIN), window.innerWidth - w - MARGIN);
    const above = at.top - h - MARGIN >= MARGIN;
    setPlace({ left: `${left}px`, top: `${above ? at.top - h - MARGIN : at.bottom + MARGIN}px`, '--point': `${Math.min(Math.max(at.x - left, 14), w - 14)}px`, above });
  }, []);
  useEffect(() => {
    if (!at) return undefined;
    const timer = setTimeout(onClose, READ_MS);
    window.addEventListener('pointerdown', onClose);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', onClose);
    };
  }, []);

  if (!at) {
    return html`
      <div class="nudge is-message" role="alert">
        <span>${text}</span>
        <button type="button" onClick=${onClose}>OK</button>
      </div>
    `;
  }
  const { above, ...style } = place ?? {};
  return html`<div ref=${ref} class=${`nudge ${above === false ? 'is-below' : ''}`} role="alert" style=${place ? style : { visibility: 'hidden' }}>${text}</div>`;
}
