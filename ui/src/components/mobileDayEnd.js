// The end of the day on a phone, one question per screen: which Grub leaves,
// which eggs to swap, then the new day. The computer version, which has it
// all in one panel, is turnControls.js; the rules they share are in
// dayEnd.js and in the functions imported from there.
import { html } from 'htm/preact';
import { useEffect, useState } from 'preact/hooks';
import { activeWeatherEffect, activeWeatherName, isPhaseBoundaryDay, parseIntField } from '../engine.js';
import { exchangeToday, exchangeBlock, stillChoosing } from '../dayEnd.js';
import { grubImagePath } from '../grubArt.js';
import { chickenImagePath } from '../chickenArt.js';
import { forcedDiscardSide, revealIntroLine, buildLedgerLines, WeatherCard } from './turnControls.js';
import { EggSwap } from './mobileEggs.js';
import { faceUpGrub } from '../targets.js';
import { Icon, Art, Screen } from './mobileParts.js';

const BLOCKED = {
  predator: 'A predator has marked you, so you can’t swap eggs today.',
  rain: 'It’s pouring, so there is no swapping today.',
  noEggs: 'You have no eggs to swap today.',
};

// Bonus food, rain or a flood: what today's weather does to the exchange.
function weatherNote(state) {
  const effect = activeWeatherEffect(state);
  const name = activeWeatherName(state);
  if (effect?.eggExchangeBonusFoodIfParticipating) return `${name}: swap at least 1 egg and get ${effect.eggExchangeBonusFoodIfParticipating} extra food.`;
  if (effect?.onPhaseEnd?.()?.discardAllFood) return `${name}: everyone loses all their food tonight, even what you swap for now.`;
  return null;
}

function GrubChoice({ state, side, selected, onPick }) {
  const card = faceUpGrub(state.grubDecks[side]);
  return html`
    <button type="button" class="mp-leaving" aria-pressed=${selected} disabled=${!card || !onPick} onClick=${onPick}>
      <${Art} src=${card && grubImagePath(card.name)} name=${card?.name ?? '—'} />
      <span>
        <i>${side === 'inside' ? 'In the Coop' : 'Outside'}</i>
        <b>${card?.name ?? 'No grub here'}</b>
        ${card && html`<span>${parseIntField(card.health, 0) === 0 ? 'No health, free to take' : `${state.grubDecks[side].faceUp.currentHealth} of ${parseIntField(card.health, 0)} health`}</span><span>Beat it for: ${card.reward}</span>`}
      </span>
      ${selected && card && html`<strong><${Icon} name="check" size=${18} />Leaves</strong>`}
    </button>
  `;
}

// How each player stands with their eggs, with a way past anyone who has
// walked away.
function Choices({ state, chosen, deciderId, skipped, myPlayerId, playerNames, onSkip }) {
  const answer = (p) => {
    const block = exchangeBlock(state, p);
    if (block) return { predator: 'can’t swap today', rain: 'no swapping in the rain', noEggs: 'has no eggs' }[block];
    const amount = chosen[p.id];
    if (amount !== undefined) return amount > 0 ? `swaps ${amount}` : 'keeps their eggs';
    if (skipped.includes(p.id)) return 'skipped, keeps their eggs';
    return p.id === deciderId ? 'chooses last' : 'choosing';
  };
  const waiting = stillChoosing(state, chosen, deciderId, skipped);
  return html`
    <div class="mp-choices">
      ${state.players
        .filter((p) => p.alive && p.id !== myPlayerId)
        .map(
          (p) => html`
            <div key=${p.id} class=${waiting.includes(p) ? 'is-waiting' : ''}>
              <${Art} src=${chickenImagePath(p.chickenName, p.stage)} name=${p.chickenName} />
              <span><b>${playerNames?.[p.id] ?? p.id}</b><span>${answer(p)}</span></span>
              ${onSkip && waiting.includes(p) && html`<button type="button" onClick=${() => onSkip(p.id)}>Skip</button>`}
            </div>
          `,
        )}
    </div>
  `;
}

function NewDay({ state, reveal, playerNames, onFlip, onDone }) {
  // A card is only drawn as a phase begins; otherwise yesterday's still holds.
  const drawn = isPhaseBoundaryDay(state.day, state.season);
  const [flipped, setFlipped] = useState(!drawn);
  const flip = () => {
    setFlipped(true);
    onFlip();
  };
  return html`
    <${Screen} title=${reveal.seasonRolledOver ? `${state.season} begins` : `Day ${state.day} begins`} sub=${flipped ? revealIntroLine(reveal, drawn) : 'New weather. Turn the card over.'} class="mp-newday">
      <div class="mp-scroll">
        <div class="mp-newday-card"><${WeatherCard} state=${state} flipped=${flipped} onFlip=${flip} /></div>
        <ul class="mp-ledger">
          ${buildLedgerLines(reveal, playerNames).map((l, i) => html`<li key=${i} class=${l.good ? '' : 'is-bad'}>${l.text}</li>`)}
        </ul>
      </div>
      <footer class="mp-foot">
        <button type="button" class="mp-main" onClick=${flipped ? onDone : flip}>${flipped ? `Start day ${state.day}` : 'Turn over the weather'}</button>
      </footer>
    <//>
  `;
}

export function MobileDayEnd({
  state,
  onSubmitDayEnd,
  onCancel,
  myPlayerId,
  playerNames,
  pendingExchanges: chosen,
  onSetExchangeAmount,
  dayEndReveal,
  onDismissReveal,
  onWeatherFlip,
  onEndGame,
}) {
  const deciderId = state.turnOrder[state.currentPlayerIndex];
  const decides = myPlayerId == null || myPlayerId === deciderId;
  const me = state.players.find((p) => p.id === (myPlayerId ?? deciderId));
  const deciderName = playerNames?.[deciderId] ?? deciderId;
  const [side, setSide] = useState('inside');
  const [step, setStep] = useState(decides ? 'grub' : 'eggs');
  // The last player's own amount goes out with the day, not before it.
  const [myEggs, setMyEggs] = useState(undefined);
  const [skipped, setSkipped] = useState([]);
  // The panel stays up from one day's end into the next day's reveal.
  useEffect(() => {
    if (!dayEndReveal) return;
    setStep(decides ? 'grub' : 'eggs');
    setMyEggs(undefined);
    setSkipped([]);
  }, [dayEndReveal]);

  if (dayEndReveal) {
    return html`<${NewDay} key=${`${dayEndReveal.season}|${dayEndReveal.day}`} state=${state} reveal=${dayEndReveal} playerNames=${playerNames} onFlip=${onWeatherFlip} onDone=${onDismissReveal} />`;
  }

  const discardSide = forcedDiscardSide(state, side);
  const swapping = exchangeToday(state);
  const lastDay = state.season === 'Fall' && state.day === 7;
  const finish = (eggs) => onSubmitDayEnd({ discardSide, myEggs: eggs });
  const title = `End of day ${state.day}`;

  if (decides && step === 'grub') {
    return html`
      <${Screen} title=${title} sub=${swapping ? 'Step 1 of 3. Pick the grub that leaves.' : 'Pick the grub that leaves. A new one takes its place.'} onBack=${onCancel}>
        <div class="mp-scroll mp-leavings">
          ${['inside', 'outside'].map((s) => html`<${GrubChoice} key=${s} state=${state} side=${s} selected=${discardSide === s} onPick=${() => setSide(s)} />`)}
          ${state.players.length > 1 && html`<p class="mp-small is-centered">You played last, so you choose for everyone.</p>`}
        </div>
        <footer class="mp-foot">
          <button type="button" class="mp-main" onClick=${() => (swapping ? setStep('eggs') : finish())}>${swapping ? 'Next: swap eggs' : lastDay ? 'End the last day' : 'Start the new day'}</button>
        </footer>
      <//>
    `;
  }

  const waiting = stillChoosing(state, chosen, deciderId, skipped);
  const block = me.alive ? exchangeBlock(state, me) : 'dead';
  const mine = decides ? myEggs : chosen[me.id];
  const others = (onSkip) =>
    state.players.length > 1 && html`<${Choices} state=${state} chosen=${chosen} deciderId=${deciderId} skipped=${skipped} myPlayerId=${me.id} playerNames=${playerNames} onSkip=${onSkip} />`;

  if (swapping && !block && (decides ? step === 'eggs' : step === 'change' || mine === undefined)) {
    return html`
      <${Screen} title="Egg Exchange" sub=${`${title}${decides ? ', step 2 of 3' : ''}. Tap the eggs you want to swap for food.`} onBack=${decides ? () => setStep('grub') : undefined}>
        <${EggSwap}
          state=${state}
          player=${me}
          first=${mine ?? chosen[me.id] ?? 0}
          onSwap=${(amount) => {
            if (!decides) {
              onSetExchangeAmount(me.id, amount);
              setStep('eggs');
            } else if (waiting.length === 0) finish(amount);
            else {
              setMyEggs(amount);
              setStep('wait');
            }
          }}
        >
          ${weatherNote(state) && html`<p class="mp-note">${weatherNote(state)}</p>`}
          ${others()}
        <//>
      <//>
    `;
  }

  // Everyone else's view once they're done, and the last player's while
  // someone is still choosing.
  const standing = !swapping
    ? null
    : block === 'dead'
      ? null
      : block
        ? BLOCKED[block]
        : mine > 0
          ? `You swap ${mine} egg${mine === 1 ? '' : 's'}.`
          : 'You keep your eggs.';
  return html`
    <${Screen}
      title=${title}
      sub=${decides ? 'Once everyone has chosen, you start the new day.' : swapping ? `${deciderName} starts the new day once everyone has chosen.` : `${deciderName} is picking which grub leaves.`}
      onBack=${decides ? () => setStep(block ? 'grub' : 'eggs') : undefined}
    >
      <div class="mp-scroll mp-leavings">
        ${standing && html`<p class="mp-note">${standing}</p>`}
        ${standing && !block && html`<button type="button" class="mp-second" onClick=${() => (decides ? setStep('eggs') : setStep('change'))}>Change my mind</button>`}
        ${swapping && others(decides ? (id) => setSkipped([...skipped, id]) : undefined)}
        ${!swapping && ['inside', 'outside'].map((s) => html`<${GrubChoice} key=${s} state=${state} side=${s} />`)}
      </div>
      <footer class="mp-foot">
        ${decides
          ? html`<button type="button" class="mp-main" disabled=${waiting.length > 0} onClick=${() => finish(myEggs)}>${waiting.length > 0 ? `Waiting for ${waiting.length === 1 ? (playerNames?.[waiting[0].id] ?? waiting[0].id) : `${waiting.length} players`}` : 'Start the new day'}</button>`
          : html`<button type="button" class="mp-second" onClick=${onEndGame}>Leave or end the game</button>`}
      </footer>
    <//>
  `;
}
