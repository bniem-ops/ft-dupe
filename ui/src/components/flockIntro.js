import { html } from 'htm/preact';
import { useEffect, useRef } from 'preact/hooks';
import { playSound } from '../effects.js';
import { chickenThumbPath } from '../chickenArt.js';
import { predatorThumbPath } from '../predatorArt.js';
import { monogram } from '../cardVisuals.js';
import { boardImageForDifficulty, playerColor } from './board.js';
import { EffectsControls } from './effectsControls.js';
import { useMotion } from './opening.js';

const DEAL_GAP_MS = 170;
const HOLD_MS = 2600;

export function IntroCard({ art, name, detail, color, delay, hidden }) {
  return html`
    <div class="fi-card" style=${{ '--delay': `${delay}ms` }}>
      <div class="fi-art">
        <span class="monogram">${hidden ? '?' : monogram(name)}</span>
        ${art && html`<img src=${art} alt="" onError=${(e) => { e.currentTarget.style.display = 'none'; }} />`}
      </div>
      <div class="cs-plate" style=${color ? { background: color } : undefined}>
        <div class="fi-name">${name}</div>
        <div class="fi-detail">${detail}</div>
      </div>
    </div>
  `;
}

// The step between the last Lock In and the board: everyone's bird is dealt
// out, then the predators they're up against. Purely for show, on top of a
// game that has already started, so a tap (or Escape) skips it.
export function FlockIntro({ state, playerNames, onDone }) {
  const { still, factor } = useMotion();
  const flock = state.config.players;
  const { regular } = state.config.predators;
  const predatorsAt = 500 + flock.length * DEAL_GAP_MS + 450;
  const total = predatorsAt + (regular.length + 1) * DEAL_GAP_MS + HOLD_MS;

  useEffect(() => {
    if (still) {
      onDone();
      return undefined;
    }
    const at = (ms, fn) => setTimeout(fn, ms * factor);
    const timers = [
      ...flock.map((_, i) => at(350 + i * DEAL_GAP_MS, () => playSound('deal'))),
      ...[...regular, 'boss'].map((_, i) => at(predatorsAt + i * DEAL_GAP_MS, () => playSound('deal'))),
      at(predatorsAt + (regular.length + 1) * DEAL_GAP_MS + 150, () => playSound('hit')),
      at(total, onDone),
    ];
    return () => timers.forEach(clearTimeout);
  }, [still, factor]);

  // The Lock In tap itself can still be bouncing (same guard as CombatScene).
  const openedAt = useRef(Date.now());
  const skip = () => Date.now() - openedAt.current > 400 && onDone();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return html`
    <div class="flock-intro" style=${{ '--pace': factor, '--total': `${total}ms` }} onClick=${skip}>
      <div class="fi-ground" style=${{ backgroundImage: `url(${boardImageForDifficulty(state.config.difficulty)})` }}></div>
      <div class="cs-topline" onClick=${(e) => e.stopPropagation()}>
        <span class="cs-place">${state.season} · Day ${state.day}</span>
        <${EffectsControls} />
        <button type="button" class="fx-btn" onClick=${onDone}>Skip</button>
      </div>
      <div class="fi-title">${flock.length === 1 ? 'One brave bird' : 'The flock is ready'}</div>
      <div class="fi-row is-flock">
        ${flock.map(
          (p, i) => html`<${IntroCard}
            key=${p.id}
            art=${chickenThumbPath(p.chickenName)}
            name=${playerNames[p.id] ?? p.id}
            detail=${p.chickenName}
            color=${playerColor(state, p.id)}
            delay=${300 + i * DEAL_GAP_MS}
          />`,
        )}
      </div>
      <div class="fi-against" style=${{ '--delay': `${predatorsAt - 250}ms` }}><span>AGAINST</span></div>
      <div class="fi-row is-predators">
        ${regular.map(
          (name, i) => html`<${IntroCard} key=${name} art=${predatorThumbPath(name)} name=${name} detail="Predator" delay=${predatorsAt + i * DEAL_GAP_MS} />`,
        )}
        <${IntroCard} hidden name="The Boss" detail="Still hiding" delay=${predatorsAt + regular.length * DEAL_GAP_MS} />
      </div>
    </div>
  `;
}
