import { html } from 'htm/preact';
import { useMemo, useRef, useState } from 'preact/hooks';
import { HowToPlay } from './howToPlay.js';
import { Icon } from './icons.js';
import { chickenThumbPath, CHICKENS_WITH_ART } from '../chickenArt.js';

const CODE_LENGTH = 4;
const NAME_STORAGE_KEY = 'flockName';

// Four birds from the roster, different every visit, dealt out around the
// menu like cards on a table.
function dealFan() {
  const deck = [...CHICKENS_WITH_ART];
  return Array.from({ length: 4 }, () => deck.splice(Math.floor(Math.random() * deck.length), 1)[0]);
}

// One screen for every way into a game: claim a name, then either host
// (creates a lobby with default settings you edit live once you're in it),
// join a code (no separate screen — the 4 boxes accept a paste of the
// whole code and auto-advance), or skip straight to a solo game.
export function Entry({ onHost, onJoin, onSolo, error }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME_STORAGE_KEY) ?? '');
  const [code, setCode] = useState(['', '', '', '']);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  // 'host' | 'join' while that request is on its way — reaching the lobby
  // takes a couple of round trips, and a second tap would open a second one.
  const [busy, setBusy] = useState(null);
  const fan = useMemo(dealFan, []);
  const boxRefs = [useRef(null), useRef(null), useRef(null), useRef(null)];

  const trimmedName = name.trim();
  const fullCode = code.join('');

  function saveName() {
    if (trimmedName) localStorage.setItem(NAME_STORAGE_KEY, trimmedName);
  }

  function setChar(i, char) {
    setCode((cur) => {
      const next = [...cur];
      next[i] = char;
      return next;
    });
  }

  function handleBoxInput(i, e) {
    const raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (raw.length > 1) {
      // A paste landed in one box — spread it across this box and the rest.
      const chars = raw.slice(0, CODE_LENGTH - i).split('');
      setCode((cur) => {
        const next = [...cur];
        chars.forEach((c, offset) => {
          next[i + offset] = c;
        });
        return next;
      });
      const lastIndex = Math.min(i + chars.length, CODE_LENGTH - 1);
      boxRefs[lastIndex].current?.focus();
      return;
    }
    setChar(i, raw);
    if (raw && i < CODE_LENGTH - 1) boxRefs[i + 1].current?.focus();
  }

  function handleBoxKeyDown(i, e) {
    if (e.key === 'Backspace' && !code[i] && i > 0) {
      boxRefs[i - 1].current?.focus();
    }
  }

  function handleHost(e) {
    e.preventDefault();
    if (!trimmedName) return;
    saveName();
    setBusy('host');
    onHost(trimmedName).finally(() => setBusy(null));
  }

  function handleJoin(e) {
    e.preventDefault();
    if (!trimmedName || fullCode.length !== CODE_LENGTH) return;
    saveName();
    setBusy('join');
    onJoin(trimmedName, fullCode).finally(() => setBusy(null));
  }

  function handleSolo(e) {
    e.preventDefault();
    if (!trimmedName) return;
    saveName();
    onSolo(trimmedName);
  }

  return html`
    <div class="entry-screen">
      <div class="entry-stack">
        <div class="entry-fan" aria-hidden="true">
          ${fan.map(
            (bird, i) => html`<div key=${bird} class=${`entry-fan-card is-${i + 1}`}>
              <img src=${chickenThumbPath(bird)} alt="" />
              <span>${bird.split(',')[0]}</span>
            </div>`,
          )}
        </div>
        <div class="panel entry-card">
          <div class="entry-title">
            <h1 class="entry-wordmark is-dropping" aria-label="Flock Together">
              ${['Flock', 'Together'].map(
                (word, w) => html`<span key=${word} class="entry-word" aria-hidden="true">
                  ${word.split('').map((letter, i) => html`<span key=${i} style=${{ '--i': w * 5 + i }}>${letter}</span>`)}
                </span>`,
              )}
            </h1>
            <p class="entry-tagline">Survive the season. Keep the flock fed.</p>
          </div>

          ${error && html`<div class="error-banner">${error}</div>`}

          <label class="entry-name-field">
            Your name
            <input
              type="text"
              value=${name}
              onInput=${(e) => setName(e.target.value)}
              onBlur=${saveName}
              placeholder="Enter your name"
              maxlength="20"
            />
          </label>

          <button type="button" class="btn-gold entry-host-btn" disabled=${!trimmedName || busy} onClick=${handleHost}>
            ${busy === 'host' ? 'Opening the coop…' : 'Host a flock'}
          </button>

          <div class="entry-join">
            <span class="entry-join-label">Or join one with its code</span>
            <div class="entry-join-row">
              ${code.map(
                (char, i) => html`<input
                  key=${i}
                  ref=${boxRefs[i]}
                  type="text"
                  aria-label=${`Code letter ${i + 1}`}
                  class=${`entry-code-box ${char ? 'is-filled' : ''}`}
                  maxlength=${CODE_LENGTH}
                  value=${char}
                  onInput=${(e) => handleBoxInput(i, e)}
                  onKeyDown=${(e) => handleBoxKeyDown(i, e)}
                />`,
              )}
              <button
                type="button"
                class="btn-gold entry-join-btn"
                disabled=${!trimmedName || fullCode.length !== CODE_LENGTH || busy}
                onClick=${handleJoin}
              >
                ${busy === 'join' ? '…' : 'Join'}
              </button>
            </div>
          </div>

          <div class="entry-more">
            <button type="button" class="btn-wood entry-solo-btn" disabled=${!trimmedName || busy} onClick=${handleSolo}><${Icon} name="egg" /> Play alone</button>
            <button type="button" class="btn-wood entry-howto-btn" onClick=${() => setShowHowToPlay(true)}><${Icon} name="help" /> How to play</button>
          </div>
        </div>
      </div>
      ${showHowToPlay && html`<${HowToPlay} onClose=${() => setShowHowToPlay(false)} />`}
    </div>
  `;
}
