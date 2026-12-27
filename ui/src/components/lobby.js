import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { DifficultySettings, DifficultyBlurb } from './createGame.js';
import { Nest, useSoundOnIncrease } from './opening.js';
import { Icon } from './icons.js';

function FlockSizeField({ value, onChange, minPlayers, eggspansion }) {
  const maxPlayers = eggspansion ? 6 : 5;
  const notes = [
    minPlayers > 1 && `${minPlayers} of you are here already.`,
    !eggspansion && 'Six needs the Eggspansion pack.',
  ].filter(Boolean);
  return html`
    <div class="setting">
      <span class="setting-label">Flock size</span>
      <div class="setting-chips" style=${{ '--across': 6 }}>
        ${[1, 2, 3, 4, 5, 6].map(
          (n) => html`<button key=${n} type="button" class="chip" aria-pressed=${value === n} disabled=${n > maxPlayers || n < minPlayers} onClick=${() => onChange(n)}>${n}</button>`,
        )}
      </div>
      ${notes.length > 0 && html`<p class="setting-note">${notes.join(' ')}</p>`}
    </div>
  `;
}

// Each player is an egg in a nest, in a natural shell version of the color
// their bird will wear on the board. It drops in when they arrive and hops
// when they ready up; the draft is where it hatches.
function PerchRow({ seat, index, isHost }) {
  const settled = seat && (isHost || seat.ready);
  return html`
    <div class=${`perch-row ${seat ? '' : 'is-empty'} ${settled ? 'is-ready' : ''}`}>
      <${Nest} seat=${index} empty=${!seat} />
      <span class="perch-name">${seat ? seat.name : 'Empty perch'}</span>
      ${seat && html`<span key=${String(!!settled)} class="perch-tag">${settled && html`<${Icon} name="check" size=${18} />`}${isHost ? 'Host' : seat.ready ? 'Ready' : 'Not ready'}</span>`}
    </div>
  `;
}

function CopyCodeButton({ code }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () => navigator.clipboard?.writeText(code).then(() => setCopied(true)).catch(() => {});
  return html`<button type="button" class="btn-wood roost-copy-btn" onClick=${copy}><${Icon} name=${copied ? 'check' : 'copy'} size=${18} />${copied ? 'Copied' : 'Copy code'}</button>`;
}

// One component for both roles, per HANDOFF.md — host gets editable
// settings + Start, guest gets a read-only summary + a Ready toggle.
// Settings (hostConfig) are live now, not a one-time setup step: every
// pill click here writes straight to Firestore via onUpdateHostConfig.
export function Lobby({ role, code, hostConfig, seats, myPlayerId, onUpdateHostConfig, onStart, onToggleReady, onLeave, error }) {
  const isHost = role === 'host';
  const seatIds = Array.from({ length: hostConfig.playerCount }, (_, i) => `p${i + 1}`);
  const filledCount = seatIds.filter((id) => seats[id]).length;
  const allFilled = filledCount === seatIds.length;
  const hostName = seats.p1?.name ?? 'Host';
  const unreadyNames = seatIds.filter((id) => id !== 'p1' && seats[id] && !seats[id].ready).map((id) => seats[id].name);
  const mySeat = seats[myPlayerId];
  useSoundOnIncrease(filledCount, 'pop');
  useSoundOnIncrease(seatIds.filter((id) => seats[id]?.ready).length, 'peep');

  const missing = seatIds.length - filledCount;

  return html`
    <div class="entry-screen">
      <div class="panel roost-card">
        <header class="roost-header">
          <div class="roost-heading">
            <h1 class="roost-title">${isHost ? 'The roost' : `${hostName}’s roost`}</h1>
            <p class="roost-subtitle">
              ${missing > 0 ? `Waiting for ${missing} more.` : isHost ? 'Everyone’s here. Start when you’re ready.' : 'Everyone’s here.'}
            </p>
          </div>
          <div class="roost-code">
            <span class="roost-code-value" role="img" aria-label=${`Code ${code.split('').join(' ')}`}>
              ${code.split('').map((c, i) => html`<span key=${i} style=${{ '--i': i }}>${c}</span>`)}
            </span>
            <${CopyCodeButton} code=${code} />
          </div>
          <button type="button" class="btn-wood roost-leave-btn" onClick=${onLeave}>Leave</button>
        </header>

        ${error && html`<div class="error-banner">${error}</div>`}

        <div class="roost-body">
          <div class="roost-perches">
            ${seatIds.map((id, i) => html`<${PerchRow} key=${id} seat=${seats[id]} index=${i} isHost=${id === 'p1'} />`)}
          </div>

          <div class="roost-settings">
            ${isHost
              ? html`
                  <${FlockSizeField}
                    value=${hostConfig.playerCount}
                    minPlayers=${Math.max(1, filledCount)}
                    eggspansion=${hostConfig.eggspansion}
                    onChange=${(playerCount) => onUpdateHostConfig({ playerCount })}
                  />
                  <${DifficultySettings}
                    eggspansion=${hostConfig.eggspansion}
                    difficulty=${hostConfig.difficulty}
                    onChangeEggspansion=${(eggspansion) => onUpdateHostConfig({ eggspansion })}
                    onChangeDifficulty=${(difficulty) => onUpdateHostConfig({ difficulty })}
                  />
                `
              : html`
                  <div class="setting">
                    <span class="setting-label">Set by the host</span>
                    <div class="roost-summary-row"><span>Flock size</span><b>${hostConfig.playerCount}</b></div>
                    <div class="roost-summary-row"><span>Eggspansion pack</span><b>${hostConfig.eggspansion ? 'On' : 'Off'}</b></div>
                    <div class="roost-summary-row"><span>Difficulty</span><b>${hostConfig.difficulty}${hostConfig.difficulty === 4 ? ', normal' : ''}</b></div>
                    <${DifficultyBlurb} difficulty=${hostConfig.difficulty} eggspansion=${hostConfig.eggspansion} />
                  </div>
                `}
          </div>
        </div>

        <footer class="roost-footer">
          <p class="roost-footer-text">
            ${!isHost
              ? 'Waiting for the host to start.'
              : unreadyNames.length > 0
                ? `${unreadyNames.join(', ')} ${unreadyNames.length === 1 ? 'hasn’t' : 'haven’t'} readied up.${allFilled ? ' You can start anyway.' : ''}`
                : ''}
          </p>
          ${isHost
            ? html`<button type="button" class=${`btn-gold roost-start-btn ${allFilled ? 'is-go' : ''}`} disabled=${!allFilled} onClick=${onStart}>Start game</button>`
            : html`<button type="button" class=${`${mySeat?.ready ? 'btn-paper' : 'btn-gold'} roost-ready-btn`} aria-pressed=${!!mySeat?.ready} onClick=${() => onToggleReady(!mySeat?.ready)}>
                ${mySeat?.ready ? html`<${Icon} name="check" /> Ready` : 'I’m ready'}
              </button>`}
        </footer>
      </div>
    </div>
  `;
}
