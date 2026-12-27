import { html } from 'htm/preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { findChicken, findPredator, getActiveChickenAbilities, OUTSIDE_LOCATIONS } from '../engine.js';
import { chickenImagePath, chickenThumbPath, stageWord } from '../chickenArt.js';
import { predatorThumbPath } from '../predatorArt.js';
import { cleanEffectText } from '../combatSteps.js';
import { playSound } from '../effects.js';
import { usePhone } from '../phone.js';
import { PLAYER_COLORS } from './board.js';
import { DiceRange } from './die.js';
import { Icon } from './icons.js';
import { Egg, Nest, useMotion, useSoundOnIncrease } from './opening.js';

// When a portrait's egg rocks, cracks and falls open. The first ones also
// wait for the barn doors, and the second bird follows the first.
const HATCH = { doors: 650, crack: 450, open: 1000, gone: 1600, apart: 260 };
const START_LOCATIONS = ['Coop', ...OUTSIDE_LOCATIONS];

const hideBroken = (e) => { e.currentTarget.style.display = 'none'; };
const withoutTitle = (name) => name.split(',')[0].trim();

// The part before a comma ("Aracorn, Heir of Condor" is a name and a title),
// then the last word of a long one, so the button stays one line.
function shortName(name) {
  const full = withoutTitle(name);
  return full.length <= 14 ? full : full.split(/\s+/).pop();
}

// "Production" in the chicken data is a sentence ("Roll 1 die: 3-6 = +1 egg,
// else nothing") or the stage-1 short form ("+1 food"). Shown as the dice
// that count, or the food it's sure to make.
function Production({ production }) {
  if (!production) return null;
  const flat = production.match(/^\+(\d+)\s*(food|egg)$/i);
  if (flat) return html`<span class="bird-stat"><${Icon} name=${flat[2].toLowerCase()} size=${16} /><b>${flat[1]}</b> a turn</span>`;
  const roll = production.match(/(\d+)-(\d+)\s*=\s*\+\d+\s*(food|egg)/i);
  if (roll) return html`<span class="bird-stat" title=${production}><${DiceRange} from=${Number(roll[1])} to=${Number(roll[2])} /><${Icon} name=${roll[3].toLowerCase()} size=${17} /></span>`;
  return html`<span class="bird-stat">${production}</span>`;
}

function StageRow({ name, stage }) {
  return html`
    <div class="bird-stage">
      <div class="bird-stage-head">
        <b>${stageWord(name, stage.stage)}</b>
        <span>${stage.mealsToNext ? `${stage.mealsToNext} meals to grow` : 'Fully grown'}</span>
      </div>
      <div>
        ${stage.abilities
          .filter((a) => a.text)
          .map((a, i) => html`<p key=${i} class="bird-ability">${a.name && html`<b>${a.name}.</b>${' '}`}${a.text}${/[.!?]$/.test(a.text) ? '' : '.'}</p>`)}
        <div class="bird-stats">
          <span class="bird-stat" aria-label=${`${stage.health ?? '?'} health`}><${Icon} name="heart" size=${16} color="var(--gs-heart)" /><b>${stage.health ?? '?'}</b></span>
          <span class="bird-stat" aria-label=${`Attack ${stage.attackStrength ?? '?'}`}><${Icon} name="claws" size=${16} /><b>${stage.attackStrength ?? '?'}</b> attack</span>
          <${Production} production=${stage.production} />
        </div>
      </div>
    </div>
  `;
}

// The bird's portrait, under an egg the first time you see it.
function Portrait({ name, hatchAfter, onHatched }) {
  const { still, factor } = useMotion();
  const [egg, setEgg] = useState(hatchAfter != null && !still ? 'whole' : null);
  const art = chickenImagePath(name, 1);
  useEffect(() => {
    if (!egg) {
      onHatched();
      return undefined;
    }
    const at = (ms, fn) => setTimeout(fn, (ms + hatchAfter) * factor);
    const timers = [
      at(HATCH.crack, () => { setEgg('cracked'); playSound('crack'); }),
      at(HATCH.open, () => { setEgg('hatched'); playSound('peep'); onHatched(); }),
      at(HATCH.gone, () => setEgg(null)),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);
  return html`
    <span class=${`bird-art ${egg === 'hatched' ? 'is-hatching' : ''}`}>
      ${art && html`<img style=${{ backgroundImage: `url(${chickenThumbPath(name)})` }} src=${art} alt="" onError=${hideBroken} />`}
      ${egg && html`<span class=${`draft-hatch is-${egg}`}><${Egg} matte state=${egg} /></span>`}
    </span>
  `;
}

function BirdCard({ name, color, picked, lockedIn, onPick, ...portrait }) {
  const chicken = findChicken(name);
  const mine = lockedIn === name;
  return html`
    <button
      type="button"
      class=${`bird ${picked ? 'is-picked' : ''} ${mine ? 'is-locked' : ''} ${lockedIn && !mine ? 'is-passed' : ''}`}
      style=${{ '--seat': color }}
      aria-pressed=${picked}
      disabled=${!!lockedIn}
      onClick=${onPick}
    >
      <span class="bird-top">
        <${Portrait} name=${name} ...${portrait} />
        <span class="bird-plate">
          <span class="bird-name">${name}</span>
          <span class="bird-breed">${chicken.breed}</span>
          ${chicken.flavorQuote && html`<span class="bird-quote">“${chicken.flavorQuote}”</span>`}
          ${mine && html`<span class="bird-locked"><${Icon} name="check" size=${18} /> Locked in</span>`}
        </span>
      </span>
      <span class="bird-stages">${chicken.stages.map((s) => html`<${StageRow} key=${s.stage} name=${name} stage=${s} />`)}</span>
    </button>
  `;
}

// On a phone this is a row of small pictures that opens to the full list.
function PredatorsStrip({ predators, phone }) {
  const [open, setOpen] = useState(false);
  const cards = predators.regular.map((name) => ({ name, stage: findPredator(name).stages.find((s) => s.stage === 1) }));
  return html`
    <section class="draft-predators" aria-label="You’re up against">
      ${phone
        ? html`<button type="button" class="draft-predators-toggle" aria-expanded=${open} onClick=${() => setOpen(!open)}>
            <span>You’re up against<b>${open ? 'Hide what they do' : 'See what they do'}</b></span>
            ${cards.map(({ name }) => html`<img key=${name} src=${predatorThumbPath(name)} alt=${name} onError=${hideBroken} />`)}
          </button>`
        : html`<span class="draft-predators-label">You’re up against</span>`}
      ${(!phone || open) &&
      cards.map(
        ({ name, stage }, i) => html`
          <div class="draft-predator" key=${name} style=${{ '--i': i }}>
            <img src=${predatorThumbPath(name)} alt="" onError=${hideBroken} />
            <div>
              <div class="draft-predator-name">
                <span>${name}</span>
                <span class="bird-stat" aria-label=${`Hits back for ${stage?.returnAttack ?? '?'}`}><${Icon} name="claws" size=${16} />hits back <b>${stage?.returnAttack ?? '?'}</b></span>
              </div>
              ${stage?.effect && html`<p>${cleanEffectText(stage.effect)}</p>`}
            </div>
          </div>
        `,
      )}
    </section>
  `;
}

// Everyone else's two birds, face up. The nests are the lobby's.
function TablePanel({ seatIds, seats, chosenChicken, allCandidates, myPlayerId }) {
  const others = seatIds.filter((id) => seats[id] && id !== myPlayerId);
  if (others.length === 0) return null;
  return html`
    <aside class="panel draft-table">
      <h2>At the table</h2>
      ${others.map((id) => {
        const locked = chosenChicken[id];
        return html`
          <div key=${id} class=${`draft-seat ${locked ? 'is-locked' : ''}`}>
            <div class="draft-seat-who">
              <${Nest} seat=${seatIds.indexOf(id)} />
              <span class="draft-seat-name"><span>${seats[id].name}</span>${locked && html`<${Icon} name="check" size=${15} />`}</span>
            </div>
            ${(allCandidates?.[id] ?? []).map(
              (name) => html`
                <div key=${name} class=${`draft-seat-bird ${locked && locked !== name ? 'is-passed' : ''}`} title=${name}>
                  <img src=${chickenThumbPath(name)} alt="" onError=${hideBroken} />
                  <span>${withoutTitle(name)}</span>
                </div>
              `,
            )}
          </div>
        `;
      })}
      <p>A check means that player has locked in.</p>
    </aside>
  `;
}

// Both birds side by side, so they can be compared; a phone shows one at a
// time with tabs. dealtChickens (passed as allCandidates) is already synced
// to every device, so showing everyone's pair needs no engine change.
export function ChickenDraft({ predators, candidates, allCandidates, lockedIn, seatIds, seats, chosenChicken, myPlayerId, onLockIn, onLeave }) {
  const phone = usePhone();
  const [picked, setPicked] = useState(() => Math.max(0, candidates.indexOf(lockedIn)));
  const hatched = useRef(new Set(lockedIn ? candidates : [])).current;
  const [startingLocation, setStartingLocation] = useState('Coop');

  const pickedName = candidates[picked];
  const color = PLAYER_COLORS[seatIds.indexOf(myPlayerId)];
  const filledSeats = seatIds.filter((id) => seats[id]);
  const lockedCount = filledSeats.filter((id) => chosenChicken[id]).length;
  const waitingOn = filledSeats.filter((id) => id !== myPlayerId && !chosenChicken[id]).map((id) => seats[id].name);
  const stillChoosing = `${waitingOn.join(', ')} ${waitingOn.length === 1 ? 'is' : 'are'} still choosing`;
  const canChooseLocation = getActiveChickenAbilities(pickedName, 1).some((a) => a.mayChooseStartingLocation);

  useSoundOnIncrease(lockedCount, 'stamp');

  function pick(i) {
    if (i === picked) return;
    playSound('page');
    setPicked(i);
    setStartingLocation('Coop');
  }

  return html`
    <div class="draft-screen">
      <header class="draft-topbar">
        <h1>Choose your bird</h1>
        ${filledSeats.length > 1 && html`<span class="draft-count">${lockedCount} of ${filledSeats.length} locked in</span>`}
        <button type="button" class="btn-wood" onClick=${onLeave}>Leave</button>
      </header>

      <${PredatorsStrip} predators=${predators} phone=${phone} />

      ${phone &&
      html`<div class="draft-tabs">
        ${candidates.map(
          (name, i) => html`<button key=${name} type="button" class="draft-tab" aria-pressed=${i === picked} onClick=${() => pick(i)}>
            <img src=${chickenThumbPath(name)} alt="" onError=${hideBroken} />${withoutTitle(name)}
          </button>`,
        )}
      </div>`}

      <div class="draft-body">
        <div class="draft-birds">
          ${candidates.map(
            (name, i) =>
              (!phone || i === picked) &&
              html`<${BirdCard}
                key=${name}
                name=${name}
                color=${color}
                picked=${i === picked}
                lockedIn=${lockedIn}
                onPick=${() => pick(i)}
                hatchAfter=${hatched.has(name) ? null : hatched.size === 0 ? HATCH.doors + (phone ? 0 : i * HATCH.apart) : 0}
                onHatched=${() => hatched.add(name)}
              />`,
          )}
        </div>

        <${TablePanel} seatIds=${seatIds} seats=${seats} chosenChicken=${chosenChicken} allCandidates=${allCandidates} myPlayerId=${myPlayerId} />
      </div>

      <footer class="draft-footer">
        ${!lockedIn &&
        canChooseLocation &&
        html`<div class="draft-start" role="group" aria-label="Where to start">
          <span>Start at</span>
          ${START_LOCATIONS.map(
            (loc) => html`<button key=${loc} type="button" class="chip" aria-pressed=${startingLocation === loc} onClick=${() => setStartingLocation(loc)}>${loc}</button>`,
          )}
        </div>`}
        ${lockedIn
          ? html`<p class="draft-waiting">You locked in <b>${lockedIn}</b>. ${waitingOn.length > 0 ? `${stillChoosing}.` : 'Starting the game…'}</p>`
          : html`
              ${waitingOn.length > 0 && html`<p class="draft-waiting">${stillChoosing}</p>`}
              <button type="button" class="btn-gold draft-lockin-btn" onClick=${() => onLockIn(pickedName, canChooseLocation ? startingLocation : 'Coop')}>Lock in ${shortName(pickedName)}</button>
            `}
      </footer>
    </div>
  `;
}
