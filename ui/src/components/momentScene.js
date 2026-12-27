// The big moments, each played full screen on every device: a level-up, a
// fallen predator and its loot, the boss, a new season, new weather, and the
// end of the game. Same frame, controls and rules as CombatScene: it only
// shows what has already happened, so skipping or missing one changes
// nothing. moments.js decides when one plays; styles are in ui/moments.css.
//
// Every element is laid out in its final position and animates *into* it
// after `--at` milliseconds, so with motion reduced the finished picture is
// simply there.
import { Campfire } from './campfire.js';
import { html } from 'htm/preact';
import { Icon } from './icons.js';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { findPredator, chickenStage, seasonCardList, activeWeatherEffect } from '../engine.js';
import { useEffects, playSound } from '../effects.js';
import { cleanEffectText } from '../combatSteps.js';
import { endingText, splitLoot, weatherLook } from '../moments.js';
import { EffectsControls } from './effectsControls.js';
import { IntroCard } from './flockIntro.js';
import { WeatherFace } from './turnControls.js';
import { BOARD_ANCHORS, boardImageForDifficulty, playerColor } from './board.js';
import { chickenImagePath, stageWord } from '../chickenArt.js';
import { predatorImagePath } from '../predatorArt.js';
import { preload } from '../preload.js';
import { monogram } from '../cardVisuals.js';

const ART_WAIT_MS = 1500;
const at = (ms) => ({ '--at': `${ms}ms` });

const random = (min, max) => min + Math.random() * (max - min);

// Feathers thrown outward from the middle of the screen.
function Burst({ start, count = 26 }) {
  const feathers = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * 2 * Math.PI + random(-0.2, 0.2);
        const reach = random(24, 58);
        return {
          ...at(start + random(0, 120)),
          '--dx': `${Math.cos(angle) * reach}vmax`,
          '--dy': `${Math.sin(angle) * reach * 0.7}vmax`,
          '--turn': `${random(-540, 540)}deg`,
          '--size': `${random(12, 26)}px`,
        };
      }),
    [],
  );
  return html`<div class="ms-burst" aria-hidden="true">${feathers.map((style, i) => html`<i key=${i} class=${`ms-feather tint-${i % 4}`} style=${style}></i>`)}</div>`;
}

const FALLING = {
  // count, [shortest, longest] fall in seconds, [smallest, largest] in px
  confetti: [46, [2.6, 5], [10, 22]],
  gloom: [16, [6, 11], [12, 24]],
  petal: [30, [4, 8], [8, 15]],
  leaf: [30, [4, 8], [10, 20]],
  'leaf-gust': [34, [0.9, 2], [10, 20]],
  mote: [34, [5, 10], [4, 9]],
  dust: [60, [0.9, 2.2], [3, 7]],
  snow: [70, [3.5, 8], [4, 11]],
  hail: [50, [0.5, 0.9], [6, 11]],
  rain: [140, [0.45, 0.8], [40, 90]],
  drizzle: [36, [0.9, 1.5], [20, 44]],
  star: [60, [2, 5], [2, 5]],
  fog: [9, [9, 16], [340, 620]],
};

// Whatever is in the air. Starts partway through so the sky is never empty.
function Falling({ kind }) {
  const [count, seconds, sizes] = FALLING[kind];
  const bits = useMemo(
    () =>
      Array.from({ length: count }, () => {
        const length = random(...seconds);
        return {
          left: `${random(-5, 105)}%`,
          top: `${random(0, 100)}%`,
          '--size': `${random(...sizes)}px`,
          '--sway': `${random(-90, 90)}px`,
          animationDuration: `${length}s`,
          animationDelay: `${-random(0, length)}s`,
        };
      }),
    [],
  );
  return html`<div class=${`ms-falling is-${kind}`} aria-hidden="true">${bits.map((style, i) => html`<i key=${i} class=${`tint-${i % 4}`} style=${style}></i>`)}</div>`;
}

const hideBroken = (e) => { e.currentTarget.style.display = 'none'; };

function Portrait({ art, name, className = '', style }) {
  return html`
    <div class=${`cs-art ${className}`} style=${style}>
      <span class="monogram">${monogram(name)}</span>
      ${art && html`<img src=${art} alt="" onError=${hideBroken} />`}
    </div>
  `;
}

// A card that turns over in 3D at `turnAt`.
function FlipCard({ turnAt, back, className = '', style, children }) {
  return html`
    <div class=${`ms-flip ${className}`} style=${{ ...style, '--turn-at': `${turnAt}ms` }}>
      <div class="ms-flip-inner">
        <div class="ms-face is-back">${back}</div>
        <div class="ms-face is-front">${children}</div>
      </div>
    </div>
  `;
}

// --- Level-up ---

const LEVEL_UP_AT = 1450;

function LevelUp({ moment, nameOf }) {
  const { was, now, state } = moment;
  const abilities = chickenStage(now.chickenName, now.stage).abilities;
  const stats = [
    { icon: 'heart', label: 'Max health', from: was.maxHealth, to: now.maxHealth },
    { icon: 'claws', label: 'Attack', from: was.attackStrength, to: now.attackStrength },
  ].filter((s) => s.from !== s.to);
  return html`
    <div class="ms-rays" style=${at(LEVEL_UP_AT)}></div>
    <div class="ms-title" style=${at(LEVEL_UP_AT + 100)}>${nameOf(now.id)} is now a ${stageWord(now.chickenName, now.stage)}!</div>
    <div class="ms-row lu-row makes-room" style=${at(LEVEL_UP_AT + 100)}>
      <div class="cs-card lu-card">
        <${Portrait} art=${chickenImagePath(now.chickenName, now.stage)} name=${now.chickenName} />
        <${Portrait} art=${chickenImagePath(was.chickenName, was.stage)} name=${was.chickenName} className="lu-before" style=${at(LEVEL_UP_AT)} />
        <div class="lu-flash" style=${at(LEVEL_UP_AT - 150)}></div>
        <div class="cs-plate" style=${{ background: playerColor(state, now.id) }}>
          <div class="cs-name">${nameOf(now.id)}</div>
          <div class="cs-detail">${now.chickenName}</div>
        </div>
      </div>
      <div class="lu-gains">
        ${stats.map(
          (s, i) => html`
            <div key=${s.label} class="ms-chip" style=${at(LEVEL_UP_AT + 500 + i * 220)}>
              <span class="lu-icon"><${Icon} name=${s.icon} size=${22} /></span><span>${s.label}</span><b>${s.from} → ${s.to}</b>
            </div>
          `,
        )}
        ${abilities.map(
          (a, i) => html`
            <div key=${a.name} class="ms-note" style=${at(LEVEL_UP_AT + 1000 + i * 250)}>
              <div class="ms-note-label">New ability</div>
              <div class="ms-note-name">${a.name}</div>
              <div class="ms-note-text">${a.text}</div>
            </div>
          `,
        )}
      </div>
    </div>
    <${Burst} start=${LEVEL_UP_AT} />
  `;
}

// --- Predator defeat and its loot ---

const STAMP_AT = 700;
const LOOT_AT = 1700;

function Defeat({ moment, nameOf }) {
  const { state, predatorName, stage, killerId } = moment;
  const loot = splitLoot(findPredator(predatorName).lootDrop);
  const down = state.predators.filter((p) => p.defeated).length;
  return html`
    <div class="ms-title" style=${at(STAMP_AT)}>${predatorName} is defeated!</div>
    <div class="ms-row makes-room" style=${at(LOOT_AT - 850)}>
      <div class="cs-card df-card">
        <${Portrait} art=${predatorImagePath(predatorName, stage)} name=${predatorName} style=${at(STAMP_AT)} />
        <div class="cs-plate"><div class="cs-name">${predatorName}</div></div>
        <div class="ms-stamp" style=${at(STAMP_AT)}>Defeated</div>
      </div>
      <${FlipCard}
        className="df-loot"
        style=${at(LOOT_AT - 500)}
        turnAt=${LOOT_AT}
        back=${html`<span class="ms-back-mark">Loot</span>`}
      >
        <div class="df-loot-band">Loot drop</div>
        <div class="df-loot-body">
          <div class="df-loot-name">${loot.name}</div>
          <div class="df-loot-text">${loot.text}</div>
        </div>
        ${killerId &&
        html`<div class="cs-plate" style=${{ background: playerColor(state, killerId) }}><div class="cs-name">${nameOf(killerId)} takes it</div></div>`}
      <//>
    </div>
    <div class="df-tally" style=${at(LOOT_AT + 700)}>
      <span class="df-pips" aria-hidden="true">
        ${state.predators.map((p) => html`<i key=${p.name} class=${p.defeated ? 'is-down' : ''}></i>`)}
      </span>
      ${down} of ${state.predators.length} predators down
    </div>
  `;
}

// --- The boss ---

const BOSS_AT = 2100;

function Boss({ moment }) {
  const { boss } = moment;
  const data = findPredator(boss.name);
  const stage = data.stages.find((s) => s.stage === boss.stage);
  return html`
    <div class="bs-glow" style=${at(BOSS_AT + 300)}></div>
    <div class="ms-swap">
      <div class="ms-title bs-before" style=${at(BOSS_AT)}>Something stirs in the ${boss.location}…</div>
      <div class="ms-title bs-name" style=${at(BOSS_AT + 350)}>${boss.name}</div>
    </div>
    <div class="ms-row makes-room" style=${at(BOSS_AT + 500)}>
      <${FlipCard} className="bs-card" turnAt=${BOSS_AT} back=${html`<span class="ms-back-mark is-huge">?</span>`}>
        <${Portrait} art=${predatorImagePath(boss.name, boss.stage)} name=${boss.name} />
        <div class="cs-plate"><div class="cs-name">The Boss</div><div class="cs-detail">${data.species}</div></div>
      <//>
      <div class="lu-gains">
        <div class="ms-chip" style=${at(BOSS_AT + 800)}><span class="lu-icon"><${Icon} name="heart" size=${22} /></span><span>Health</span><b>${boss.health}</b></div>
        <div class="ms-chip" style=${at(BOSS_AT + 1000)}><span class="lu-icon"><${Icon} name="claws" size=${22} /></span><span>Return attack</span><b>${stage.returnAttack}</b></div>
        ${stage.effect &&
        html`<div class="ms-note" style=${at(BOSS_AT + 1300)}>
          <div class="ms-note-label">Predator effect</div>
          <div class="ms-note-text">${cleanEffectText(stage.effect)}</div>
        </div>`}
      </div>
    </div>
  `;
}

// --- Season change ---

const SEASON_AT = 900;
const GROWN_AT = 2100;
const SEASON_AIR = { Spring: 'petal', Summer: 'mote', Fall: 'leaf' };

function Season({ moment }) {
  const { state, from, grown } = moment;
  return html`
    <div class=${`ms-sky is-${from.toLowerCase()}`}></div>
    <div class=${`ms-sky sn-new is-${state.season.toLowerCase()}`} style=${at(SEASON_AT)}></div>
    <${Falling} kind=${SEASON_AIR[state.season]} />
    <div class="ms-swap">
      <div class="ms-title sn-old" style=${at(SEASON_AT)}>${from} ends</div>
      <div class="sn-name" style=${at(SEASON_AT)}>${state.season}</div>
    </div>
    ${grown.length > 0 &&
    html`
      <div class="ms-sub" style=${at(GROWN_AT - 200)}>${grown.length === 1 ? 'The last hunter grows stronger' : 'The predators grow stronger'}</div>
      <div class="ms-row sn-grown">
        ${grown.map(
          ({ was, now }, i) => html`
            <${FlipCard}
              key=${now.name}
              className="sn-card"
              style=${at(GROWN_AT + i * 160)}
              turnAt=${GROWN_AT + 900 + i * 260}
              back=${html`<${Portrait} art=${predatorImagePath(was.name, was.stage)} name=${was.name} />
                <div class="cs-plate"><div class="cs-name">${was.name}</div><div class="cs-detail">Stage ${was.stage}</div></div>`}
            >
              <${Portrait} art=${predatorImagePath(now.name, now.stage)} name=${now.name} />
              <div class="cs-plate"><div class="cs-name">${now.name}</div><div class="cs-detail">Stage ${now.stage} · <${Icon} name="heart" size=${13} /> ${now.health}</div></div>
            <//>
          `,
        )}
      </div>
    `}
    <div class="ms-chip" style=${at(GROWN_AT + 1900)}><${Campfire} lit size=${28} /><span>Extra Action Tokens are back for everyone</span></div>
  `;
}

// --- Weather ---

const WEATHER_AT = 350;

const activeCard = (state) => {
  const { season, cardIndex } = state.weather.active;
  return seasonCardList(season.toLowerCase(), state.config.eggspansion)[cardIndex];
};

function Weather({ moment }) {
  const { state } = moment;
  const look = weatherLook(activeCard(state).name);
  const good = activeWeatherEffect(state)?.positive ?? false;
  return html`
    <div class=${`ms-sky is-${look.sky}`}></div>
    <${Falling} kind=${look.falls} />
    ${look.flash && html`<div class="wx-flash"></div>`}
    <div class=${`wx-stage ${look.shake ? 'is-quaking' : ''}`}>
      <div class="ms-title" style=${at(0)}>${moment.midDay ? 'The weather turns!' : 'What’s our new weather?'}</div>
      <${FlipCard} className="wx-card" turnAt=${WEATHER_AT} back=${html`<span class="ms-back-mark is-huge">?</span>`}>
        <${WeatherFace} state=${state} />
      <//>
      <div class=${`ms-stamp wx-stamp ${good ? 'is-good' : ''}`} style=${at(WEATHER_AT + 900)}>${good ? 'Boon' : 'Hazard'}</div>
    </div>
  `;
}

// --- The end ---

function Ending({ moment, nameOf }) {
  const { state } = moment;
  const { won, players, predators } = state;
  const standing = predators.filter((p) => !p.defeated);
  const flock = html`
    <div class=${`fi-row is-flock en-flock ${won ? 'is-cheering' : 'is-fallen'}`}>
      ${players.map(
        (p, i) => html`<${IntroCard}
          key=${p.id}
          art=${chickenImagePath(p.chickenName, p.stage)}
          name=${nameOf(p.id)}
          detail=${p.chickenName}
          color=${playerColor(state, p.id)}
          delay=${900 + i * 170}
        />`,
      )}
    </div>
  `;
  const foes = won ? predators : standing;
  return html`
    ${won ? html`<div class="ms-rays is-gold" style=${at(300)}></div>` : html`<div class="ms-sky is-loss"></div>`}
    <${Falling} kind=${won ? 'confetti' : 'gloom'} />
    <div class=${`en-title ${won ? '' : 'is-loss'}`} style=${at(300)}>${won ? 'Victory!' : 'Defeat'}</div>
    <div class="ms-sub" style=${at(700)}>${endingText(state)}</div>
    ${flock}
    ${foes.length > 0 &&
    html`<div class=${`fi-row is-predators en-foes ${won ? 'is-beaten' : ''}`}>
      ${foes.map(
        (p, i) => html`<${IntroCard}
          key=${p.name}
          art=${p.revealed ? predatorImagePath(p.name, p.stage) : null}
          hidden=${!p.revealed}
          name=${p.revealed ? p.name : 'The Boss'}
          detail=${won ? 'Defeated' : p.revealed ? 'Still hunting' : 'Never found'}
          delay=${1500 + players.length * 170 + i * 170}
        />`,
      )}
    </div>`}
  `;
}

// --- The frame around them ---

// Lengths and sounds in milliseconds at normal speed. `place` is the bar at
// the top; `anchor` is the part of the board behind the scene.
const SCENES = {
  levelUp: {
    Body: LevelUp,
    length: () => 6200,
    place: () => 'Level up',
    anchor: 'coop',
    art: ({ was, now }) => [chickenImagePath(was.chickenName, was.stage), chickenImagePath(now.chickenName, now.stage)],
    sounds: () => [['rattle', 550], ['levelUp', LEVEL_UP_AT], ['cluck', LEVEL_UP_AT + 650]],
  },
  defeat: {
    Body: Defeat,
    length: () => 6000,
    place: () => 'Predator defeated',
    anchor: 'goldenGables',
    art: ({ predatorName, stage }) => [predatorImagePath(predatorName, stage)],
    sounds: () => [['stamp', STAMP_AT], ['page', LOOT_AT], ['chime', LOOT_AT + 350]],
  },
  boss: {
    Body: Boss,
    length: () => 7600,
    place: ({ boss }) => boss.location,
    anchor: 'badlands',
    art: ({ boss }) => [predatorImagePath(boss.name, boss.stage)],
    sounds: () => [['drum', 200], ['drum', 850], ['drum', 1300], ['drum', 1600], ['drum', 1850], ['whoosh', BOSS_AT], ['bossRoar', BOSS_AT + 350]],
  },
  season: {
    Body: Season,
    length: ({ grown }) => (grown.length > 0 ? 7000 : 5600),
    place: ({ state }) => `${state.season} · Day ${state.day}`,
    anchor: 'coop',
    art: ({ grown }) => grown.flatMap(({ was, now }) => [predatorImagePath(was.name, was.stage), predatorImagePath(now.name, now.stage)]),
    sounds: ({ grown }) => [['wind', 0], ['levelUp', SEASON_AT], ...grown.map((_, i) => ['claw', GROWN_AT + 1100 + i * 260])],
  },
  weather: {
    Body: Weather,
    length: () => 5200,
    place: ({ state }) => `${state.season} · Day ${state.day}`,
    anchor: 'coop',
    art: () => [],
    sounds: ({ state }) => [['page', WEATHER_AT], [weatherLook(activeCard(state).name).sound, WEATHER_AT + 400], ['stamp', WEATHER_AT + 900]],
  },
  ending: {
    Body: Ending,
    length: () => 8000,
    place: ({ state }) => `${state.season} · Day ${state.day}`,
    anchor: 'coop',
    art: ({ state }) => state.players.map((p) => chickenImagePath(p.chickenName, p.stage)),
    sounds: ({ state }) => (state.won ? [['fanfare', 300], ['cluck', 2600], ['cluck', 3100]] : [['drum', 100], ['fall', 500]]),
  },
};

// `fadesOut` is off when another scene follows, so the board doesn't flicker
// into view between the two.
export function MomentScene({ moment, playerNames, fadesOut, onDone }) {
  const { factor } = useEffects();
  // Fixed for the whole scene: changing speed halfway would leave the motion
  // and the sounds out of step. The new speed applies from the next one.
  const pace = useRef(factor || 1).current;
  const scene = SCENES[moment.kind];
  const length = scene.length(moment);
  const [ready, setReady] = useState(false);
  const nameOf = (id) => playerNames?.[id] ?? id;

  useEffect(() => {
    if (factor === 0) onDone();
  }, [factor]);

  useEffect(() => {
    let live = true;
    const start = () => live && setReady(true);
    Promise.all(scene.art(moment).map(preload)).then(start);
    const timer = setTimeout(start, ART_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!ready) return undefined;
    const timers = scene.sounds(moment).map(([name, ms]) => setTimeout(() => playSound(name), ms * pace));
    timers.push(setTimeout(onDone, length * pace));
    return () => timers.forEach(clearTimeout);
  }, [ready]);

  // Same guard as CombatScene: ignore the tap that caused this.
  const openedAt = useRef(Date.now());
  const skip = () => Date.now() - openedAt.current > 400 && onDone();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onDone();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const anchor = BOARD_ANCHORS[scene.anchor];
  const { state } = moment;
  return html`
    <div
      class=${`combat-scene moment-scene is-${moment.kind} ${ready ? 'is-ready' : ''} ${fadesOut ? 'fades-out' : ''}`}
      style=${{ '--pace': pace, '--length': `${length}ms` }}
      role="status"
      onClick=${skip}
    >
      <div
        class="cs-ground"
        style=${{ backgroundImage: `url(${boardImageForDifficulty(state.config.difficulty)})`, backgroundPosition: `${anchor.x}% ${anchor.y}%` }}
      ></div>
      ${ready && html`<${scene.Body} moment=${moment} nameOf=${nameOf} />`}
      <div class="cs-topline" onClick=${(e) => e.stopPropagation()}>
        <span class="cs-place">${scene.place(moment)}</span>
        <${EffectsControls} />
        <button type="button" class="fx-btn" onClick=${onDone}>Skip</button>
      </div>
    </div>
  `;
}
