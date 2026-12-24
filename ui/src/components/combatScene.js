import { html } from 'htm/preact';
import { useState, useEffect, useMemo, useRef } from 'preact/hooks';
import { buildCombatSteps } from '../combatSteps.js';
import { useEffects, playSound } from '../effects.js';
import { EffectsControls } from './effectsControls.js';
import { Hearts } from './playerPanel.js';
import { BOARD_ANCHORS, LOCATION_ANCHOR_KEY, boardImageForDifficulty, playerColor } from './board.js';
import { chickenImagePath } from '../chickenArt.js';
import { predatorImagePath } from '../predatorArt.js';
import { grubImagePath } from '../grubArt.js';
import { monogram } from '../cardVisuals.js';

const MAX_HEARTS = 8; // past this a row of hearts stops being countable
const ART_WAIT_MS = 900;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function preload(src) {
  if (!src) return Promise.resolve();
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => {});
}

// Which of the nine grid cells hold a pip. The game's own dice print a
// chicken in place of the 6.
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8] };

function Die({ value, landed, triggered }) {
  return html`
    <div class=${`cs-die ${landed ? 'is-landed' : 'is-tumbling'} ${landed && triggered ? 'is-triggered' : ''}`}>
      ${value === 6
        ? html`<span class="cs-die-chicken">🐔</span><span class="cs-die-six">6</span>`
        : Array.from({ length: 9 }, (_, i) => html`<span key=${i} class=${PIPS[value].includes(i) ? 'cs-pip' : ''}></span>`)}
    </div>
  `;
}

// Flicks through faces, slowing down, and only settles on the real result
// when the die lands.
function RollingDie({ roll, triggered, landed, factor }) {
  const [face, setFace] = useState(() => (reducedMotion() ? roll : 1 + Math.floor(Math.random() * 6)));
  useEffect(() => {
    if (landed || reducedMotion()) return undefined;
    let timer;
    let gap = 55 * factor;
    const flick = () => {
      setFace((f) => 1 + ((f + Math.floor(Math.random() * 5)) % 6));
      gap *= 1.17;
      timer = setTimeout(flick, gap);
    };
    timer = setTimeout(flick, gap);
    return () => clearTimeout(timer);
  }, [landed]);
  return html`<${Die} value=${landed ? roll : face} landed=${landed} triggered=${triggered} />`;
}

function Fighter({ side, name, detail, art, color, health, maxHealth, motion, pop }) {
  return html`
    <div class=${`cs-fighter cs-${side} ${motion}`}>
      <div class="cs-card">
        <div class="cs-art">
          <span class="monogram">${monogram(name)}</span>
          ${art && html`<img src=${art} alt="" onError=${(e) => { e.currentTarget.style.display = 'none'; }} />`}
        </div>
        <div class="cs-plate" style=${color ? { background: color } : undefined}>
          <div class="cs-name">${name}</div>
          <div class="cs-detail">${detail}</div>
        </div>
        <div class="cs-health">
          ${maxHealth > 0 && maxHealth <= MAX_HEARTS && html`<${Hearts} health=${health} maxHealth=${maxHealth} />`}
          ${maxHealth > MAX_HEARTS &&
          html`<div class="cs-bar"><div class="cs-bar-fill" style=${{ width: `${Math.min(100, (health / maxHealth) * 100)}%` }}></div></div>`}
          ${maxHealth > 0 && html`<span class="cs-health-number">${health}/${maxHealth}</span>`}
        </div>
      </div>
      ${pop && html`<div class=${`cs-pop is-${pop.tone}`}>${pop.text}</div>`}
    </div>
  `;
}

// Plays one attack from start to finish over the whole screen, on every
// device at the table. It only ever shows the engine's finished record, so
// skipping or missing it changes nothing: the board underneath is already
// up to date. The caller mounts a fresh one per attack (by key).
export function CombatScene({ state, outcome, rolls, playerNames, onDone }) {
  const { factor } = useEffects();
  const nameOf = (id) => playerNames?.[id] ?? id;
  const steps = useMemo(() => buildCombatSteps({ outcome, rolls }, nameOf), []);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [impacted, setImpacted] = useState(false);

  const attacker = state.players.find((p) => p.id === outcome.playerId);
  const attackerArt = chickenImagePath(attacker.chickenName, attacker.stage);
  const targetArt = outcome.targetType === 'predator' ? predatorImagePath(outcome.targetName, outcome.targetStage) : grubImagePath(outcome.targetName);
  const anchor = BOARD_ANCHORS[LOCATION_ANCHOR_KEY[attacker.location]];

  // Turning scenes off mid-fight ends this one too.
  useEffect(() => {
    if (factor === 0) onDone();
  }, [factor]);

  // A phone may not have loaded this art yet; don't fight in front of blanks,
  // but don't hold the table up for a slow connection either.
  useEffect(() => {
    let live = true;
    const start = () => live && setReady(true);
    Promise.all([preload(attackerArt), preload(targetArt)]).then(start);
    const timer = setTimeout(start, ART_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!ready || factor === 0) return undefined;
    const step = steps[index];
    setImpacted(step.impactAt === 0);
    const timers = step.sounds.map((s) => setTimeout(() => playSound(s.name), s.at * factor));
    if (step.impactAt > 0) timers.push(setTimeout(() => setImpacted(true), step.impactAt * factor));
    timers.push(
      setTimeout(() => {
        if (index + 1 >= steps.length) {
          onDone();
        } else {
          setImpacted(false);
          setIndex(index + 1);
        }
      }, step.duration * factor),
    );
    return () => timers.forEach(clearTimeout);
  }, [ready, index]);

  // The tap that confirmed the attack can still be bouncing; ignore the
  // first moment so it doesn't skip the scene it started.
  const openedAt = useRef(Date.now());
  function skip() {
    if (Date.now() - openedAt.current > 400) onDone();
  }
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const step = steps[index];
  const shown = impacted ? step.after : step.before;
  const popFor = (side) => (impacted ? step.pops?.find((p) => p.side === side) : null);
  const seen = steps.slice(0, index + 1).map((s) => s.kind);
  const targetDown = seen.includes('defeat') && !(seen.includes('revive') && impacted);

  const attackerMotion = [
    step.kind === 'strike' ? 'is-lunging' : '',
    step.kind === 'counter' ? (step.missed ? 'is-dodging' : impacted ? 'is-hurt' : '') : '',
    seen.includes('fallen') ? 'is-down' : '',
  ].join(' ');
  const targetMotion = [
    step.kind === 'counter' ? 'is-lunging' : '',
    step.kind === 'strike' ? (step.missed ? 'is-dodging' : impacted ? 'is-hurt' : '') : '',
    targetDown ? 'is-down' : '',
  ].join(' ');

  // Results stay hidden until the die lands or the blow connects.
  const isBlow = step.kind === 'strike' || step.kind === 'counter';
  const captionTitle = isBlow && !impacted ? '' : step.title;
  const captionText = impacted || step.kind === 'intro' ? step.text : step.kind === 'roll' ? '…' : '';

  return html`
    <div class=${`combat-scene ${ready ? 'is-ready' : ''}`} style=${{ '--pace': factor || 1 }} onClick=${skip}>
      <div
        class="cs-ground"
        style=${{ backgroundImage: `url(${boardImageForDifficulty(state.config.difficulty)})`, backgroundPosition: `${anchor.x}% ${anchor.y}%` }}
      ></div>
      <div class="cs-topline" onClick=${(e) => e.stopPropagation()}>
        <span class="cs-place">${attacker.location}</span>
        <${EffectsControls} />
        <button type="button" class="fx-btn" onClick=${onDone}>Skip</button>
      </div>

      ${ready &&
      html`
        <div class=${`cs-stage ${step.kind === 'strike' && impacted && !step.missed ? 'is-shaking' : ''}`}>
          <${Fighter}
            side="attacker"
            name=${nameOf(outcome.playerId)}
            detail=${attacker.chickenName}
            art=${attackerArt}
            color=${playerColor(state, outcome.playerId)}
            health=${shown.attackerHealth}
            maxHealth=${outcome.attackerMaxHealth}
            motion=${attackerMotion}
            pop=${popFor('attacker')}
          />
          <div class="cs-middle">
            ${step.kind === 'roll'
              ? html`<${RollingDie} key=${index} roll=${step.roll} triggered=${step.triggered} landed=${impacted} factor=${factor || 1} />`
              : !isBlow && html`<div class="cs-versus">VS</div>`}
          </div>
          <${Fighter}
            side="target"
            name=${outcome.targetName}
            detail=${outcome.targetType === 'predator' ? `Predator · stage ${outcome.targetStage}` : 'Grub'}
            art=${targetArt}
            health=${shown.targetHealth}
            maxHealth=${outcome.targetMaxHealth}
            motion=${targetMotion}
            pop=${popFor('target')}
          />
        </div>
        <div class="cs-caption" role="status">
          <div class="cs-caption-title">${captionTitle}</div>
          <div class="cs-caption-text">${captionText}</div>
        </div>
      `}
    </div>
  `;
}
