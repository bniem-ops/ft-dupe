import { render } from 'preact';
import { useState, useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import { html } from 'htm/preact';
import {
  createGame,
  applyAction,
  startTurn,
  endTurn,
  isLastPlayerOfDay,
  isLastDayOfPhase,
  advanceDay,
  useExtraActionToken,
  randomizePredatorSelection,
  dealChickenChoices,
  loadGrubCards,
  activeWeatherName,
  activeWeatherEffect,
  isImmuneToWeather,
  getActiveChickenAbilities,
  seasonCardList,
} from './engine.js';
import { Entry } from './components/entry.js';
import { SoloSetup } from './components/soloSetup.js';
import { Lobby } from './components/lobby.js';
import { ChickenDraft } from './components/chickenDraft.js';
import { Icon } from './components/icons.js';
import { remoteSession, viewFromDoc } from './remoteSession.js';
import { createSaveQueue, assertSameTurn, assertSameGrub, assertSameChoice, newLogEntries, attackId } from './saveQueue.js';
import { Board } from './components/board.js';
import { BoardStrip } from './components/boardStrip.js';
import { TopBar } from './components/topBar.js';
import { Nudge, wherePressed } from './components/nudge.js';
import { PlayerPanel } from './components/playerPanel.js';
import { ActionBar } from './components/actionBar.js';
import { TurnControls } from './components/turnControls.js';
import { ProductionReveal } from './components/productionReveal.js';
import { TargetDossier } from './components/targetDossier.js';
import { RollPicker } from './components/rollPicker.js';
import { ForesightPicker } from './components/foresightPicker.js';
import { MobilePlay } from './components/mobilePlay.js';
import { MobileTarget } from './components/mobileTarget.js';
import { MobileDayEnd } from './components/mobileDayEnd.js';
import { TableMoves } from './components/tableMoves.js';
import { EndGameDialog } from './components/endGame.js';
import { HowToPlay } from './components/howToPlay.js';
import { CombatScene } from './components/combatScene.js';
import { MomentScene } from './components/momentScene.js';
import { FlockIntro } from './components/flockIntro.js';
import { Loading, Village, BarnDoors, useBarnDoors, useMotion } from './components/opening.js';
import { EffectsControls } from './components/effectsControls.js';
import { TurnCue } from './components/turnCue.js';
import { Ambience } from './components/ambience.js';
import { useReactions, ReactButton, ReactionRow, ReactionBubbles } from './components/reactions.js';
import { shutBy } from './rules.js';
import { plainProblem } from './plainProblem.js';
import { splitCombat, outcomeSentence, cleanEffectText, effectFor, rollNote } from './combatSteps.js';
import { productionResult, readStep, findSmallMoves, pendingGains } from './smallMoves.js';
import { hold, releaseAll } from './shownCounts.js';
import { actionSentence } from './actionSentences.js';
import { useEffects } from './effects.js';
import { usePhone } from './phone.js';
import { findMoments, wasAway, endingText, turnId } from './moments.js';
import { preload, upcomingArt } from './preload.js';
import { chickenImagePath } from './chickenArt.js';
import { predatorImagePath } from './predatorArt.js';
import { monogram } from './cardVisuals.js';

const SESSION_STORAGE_KEY = 'flockSessionCode';
// How long a refresh waits to hear about its saved game before offering the
// entry screen instead. If the answer turns up later it still takes over.
const RECONNECT_WAIT_MS = 10000;
const END_GAME_TIMEOUT_MS = 20000;

// A refresh (or a reopened tab) shouldn't lose your place in a session —
// the actual GameState already lives in Firestore, so all that's missing
// client-side is which session code to reconnect to. Checked first
// against the URL (so a shared/bookmarked link also reconnects), then
// localStorage (so a bare refresh does too).
function readStoredSessionCode() {
  const fromUrl = new URLSearchParams(window.location.search).get('session');
  return fromUrl || localStorage.getItem(SESSION_STORAGE_KEY);
}

function persistSessionCode(code) {
  localStorage.setItem(SESSION_STORAGE_KEY, code);
  const url = new URL(window.location.href);
  url.searchParams.set('session', code);
  window.history.replaceState(null, '', url);
}

function clearStoredSessionCode() {
  localStorage.removeItem(SESSION_STORAGE_KEY);
  const url = new URL(window.location.href);
  url.searchParams.delete('session');
  window.history.replaceState(null, '', url);
}

// Turns a raw dispatched Action into a short log sentence — actionLog only
// stores the action objects themselves (engine/src/types.ts), not text, so
// this is purely a UI presentation concern. Played cards and the long tail
// of ability/loot actions are worded in actionSentences.js.
function formatLogEntry(action, playerNames) {
  const name = (id) => playerNames?.[id] ?? id;
  switch (action.type) {
    case 'move':
      return html`${name(action.playerId)} moved to <b>${action.destination}</b>.`;
    case 'attack':
    case 'attackWithCompanion':
      return html`${name(action.playerId)} attacked <b>${action.targetId}</b>.`;
    case 'forage':
      return html`${name(action.playerId)} foraged.`;
    case 'layEgg':
      return html`${name(action.playerId)} laid an <b>egg</b>.`;
    case 'heal':
      return html`${name(action.playerId)} healed ${action.amount}.`;
    case 'brood':
      return html`${name(action.playerId)} brooded ${name(action.targetPlayerId)}.`;
    case 'eat':
      return html`${name(action.playerId)} ate ${action.amount} food.`;
    case 'drawCard':
      return html`${name(action.playerId)} drew a <b>Bonus Card</b>.`;
    case 'productionRoll': {
      const methodNote = action.method === 'rerolled' ? ' (rerolled via Deus Eggs Machina)' : action.method === 'adjusted' ? ' (adjusted via Strategem)' : '';
      const { dice, bonus, eggs } = productionResult(action);
      const rolled = dice.map(({ roll }, i) => html`${i > 0 ? ' and ' : ''}a <b>${roll}</b>`);
      const bonusNote = bonus ? ` with +${bonus}${dice.length > 1 ? ' to each' : ''}` : '';
      const outcome = eggs > 0 ? `gained ${eggs} egg${eggs > 1 ? 's' : ''}.` : 'no egg this time.';
      return html`${name(action.playerId)} rolled ${rolled}${bonusNote} for production (needed ${action.threshold}+)${methodNote} — ${outcome}`;
    }
    case 'combatOutcome':
      return outcomeSentence(action, name);
    // Every roll made while resolving a single Attack — a Predator's own
    // effect roll, a Grub's defend roll, or Fog's dodge roll (see
    // engine/src/types.ts's CombatRollLogEntry). Multiple can ride along
    // one Attack (e.g. Fog's roll plus the target's own effect roll), each
    // its own log line, ahead of the plain "X attacked Y" line reducer.ts
    // appends for the Attack action itself.
    case 'combatRoll': {
      if (action.kind === 'fogDodge') {
        return action.triggered
          ? html`${name(action.playerId)} rolled a <b>${action.roll}</b> in the Fog — the attack missed entirely.`
          : html`${name(action.playerId)} rolled a <b>${action.roll}</b> in the Fog — no effect, the attack landed normally.`;
      }
      if (action.kind === 'evasion') {
        return action.triggered
          ? html`${name(action.playerId)} rolled a <b>${action.roll}</b> to dodge — the attack missed entirely.`
          : html`${name(action.playerId)} rolled a <b>${action.roll}</b> to dodge — no luck, the attack landed.`;
      }
      if (action.kind === 'revive') {
        return action.triggered
          ? html`${name(action.playerId)} rolled a <b>${action.roll}</b> — ${action.targetName} ${action.effectText}!`
          : html`${name(action.playerId)} rolled a <b>${action.roll}</b> for ${action.targetName}'s revive roll — it stays down.`;
      }
      if (action.kind === 'returnReduction') {
        return html`${name(action.playerId)} rolled a <b>${action.roll}</b> for Roly Poly — ${action.triggered ? action.effectText : 'no effect'}.`;
      }
      if (action.kind === 'damageHeal') {
        return html`${name(action.playerId)} rolled a <b>${action.roll}</b> for Berserker — ${action.triggered ? `healed ${action.healed}` : 'no effect'}.`;
      }
      const kindLabel = action.kind === 'grubDefend' ? "defend roll" : "effect roll";
      const effect = effectFor(action.effectText, action.roll) || cleanEffectText(action.effectText);
      const dice = (action.dice ?? [{ rolled: action.roll }]).map((d, i) => html`${i > 0 ? ' and a ' : ''}<b>${d.rolled}</b>`);
      const note = rollNote(action);
      // Fox's Staff's note already names the roll that counted.
      const sums = note && action.dice.length === 1 ? html` ${note} It counts as <b>${action.roll}</b>` : note && ` ${note.replace(/\.$/, '')}`;
      return html`${name(action.playerId)} rolled a ${dice} for ${action.targetName}'s ${kindLabel}${note ? '.' : ''}${sums}${action.triggered ? (effect ? ` — ${effect}` : '') : ' — no effect.'}`;
    }
    // Tornado's turn-start action-loss roll, Lightning Storm's turn-end
    // health-loss roll (see engine/src/types.ts's WeatherRollLogEntry).
    case 'weatherRoll':
      return action.triggered
        ? html`${name(action.playerId)} rolled a <b>${action.roll}</b> in the ${action.cardName} — ${action.effectText}.`
        : html`${name(action.playerId)} rolled a <b>${action.roll}</b> in the ${action.cardName} — no effect.`;
    case 'abilityRoll': {
      const bonusNote = action.bonus ? ` with +${action.bonus}` : '';
      const needed = action.threshold ? ` (needed ${action.threshold}+)` : '';
      return html`${name(action.playerId)} rolled a <b>${action.roll}</b>${bonusNote} for ${action.name}${needed} — ${action.triggered ? action.effectText : 'no effect'}.`;
    }
    // Superseded by the productionRoll entry the same dispatch also
    // appends (actions.ts's resolveProductionReveal) — the raw action
    // object has no roll value to show, so it'd just be a duplicate,
    // less-informative line. Filtered out wherever actionLog is rendered.
    case 'resolveProductionReveal':
      return null;
    default:
      return actionSentence(action, name);
  }
}

// Advances from `state` until either a living player's turn has started
// (production applied via startTurn) or the day has ended and needs the
// day-end prompt. Dead players are skipped entirely — startTurn doesn't
// check `alive` itself, and revival (Brood reviving mid-turn-cycle) is
// handled the next time this runs. Also stops early if the game just
// ended (e.g. an end-of-turn weather effect killed the last player).
function advanceToNextActor(state) {
  let s = state;
  if (s.gameOver) return { state: s, dayEnd: false };
  for (;;) {
    const playerId = s.turnOrder[s.currentPlayerIndex];
    const player = s.players.find((p) => p.id === playerId);
    if (player.alive) return { state: startTurn(s), dayEnd: false };
    if (isLastPlayerOfDay(s)) return { state: s, dayEnd: true };
    s = endTurn(s);
    if (s.gameOver) return { state: s, dayEnd: false };
  }
}

// Snapshots what advanceDay is about to do so the day-end reveal step can
// narrate it afterward (design_handoff_day_end/README.md "Engine / data
// changes required" #1) — advanceDay's own discard-and-redeal has already
// overwritten the discarded Grub's identity by the time `after` exists
// (turn.ts's performDailyGrubDiscard discards *and* deals a replacement in
// one pass), and everyone's pre-trade eggs/food are gone too, so both have
// to be read from `before`. Called with the state as it was right before
// advanceDay and the state it returned; nothing here re-derives anything
// advanceDay itself doesn't already compute — it just captures the same
// facts a second time, in a form the reveal can hang copy on.
function buildDayEndReveal(before, discardSide, exchanges, after) {
  const insideHasCard = !!before.grubDecks.inside.faceUp;
  const outsideHasCard = !!before.grubDecks.outside.faceUp;
  const effectiveSide =
    discardSide === 'inside' && !insideHasCard && outsideHasCard
      ? 'outside'
      : discardSide === 'outside' && !outsideHasCard && insideHasCard
        ? 'inside'
        : discardSide;
  const discardedFaceUp = before.grubDecks[effectiveSide].faceUp;
  const discardedGrub = discardedFaceUp
    ? { side: effectiveSide, cardName: loadGrubCards()[discardedFaceUp.cardId]?.name ?? null }
    : null;

  const exchangeApplies = isLastDayOfPhase(before.day) && !(before.season === 'Fall' && before.day === 7);
  const exchangeEntries = exchangeApplies
    ? before.players
        .filter((p) => p.alive)
        .map((p) => {
          const amount = exchanges.find((e) => e.playerId === p.id)?.amount ?? 0;
          const weatherEffect = activeWeatherEffect(before, p.id);
          const weatherName = activeWeatherName(before, p.id) ?? '';
          const rate = getActiveChickenAbilities(p.chickenName, p.stage).reduce((r, a) => a.eggExchangeRate ?? r, 1);
          let blockedReason = null;
          if (p.statusEffectsUntilNextEggExchange.includes('cannotParticipateInEggExchange')) {
            blockedReason = 'predator';
          } else if (
            weatherEffect?.skipNextEggExchange &&
            !isImmuneToWeather(p.chickenName, p.stage, weatherName, weatherEffect.positive ?? false) &&
            !p.pendingWeatherImmuneUntilNextTurn &&
            !p.permanentWeatherImmuneUntilNextCard
          ) {
            blockedReason = 'pouringRain';
          }
          const bonus = weatherEffect?.eggExchangeBonusFoodIfParticipating ?? 0;
          const food = blockedReason ? 0 : amount * rate + (amount > 0 ? bonus : 0);
          return { playerId: p.id, eggs: amount, food, rate, bonus: amount > 0 ? bonus : 0, blockedReason };
        })
    : [];

  const seasonRolledOver = after.season !== before.season;
  const predatorLevelUps = seasonRolledOver
    ? after.predators.filter((p, i) => !p.defeated && p.stage !== before.predators[i].stage).map((p) => p.name)
    : [];

  const personalCards = exchangeApplies
    ? after.players
        .filter((p) => p.alive && p.personalWeatherOverride)
        .map((p) => ({
          playerId: p.id,
          // The override carries its own season (usually `after.season`,
          // but read from the override itself to match how the engine's
          // own cardNameAt resolves it — see abilities/weather.ts).
          cardName:
            seasonCardList(p.personalWeatherOverride.season.toLowerCase(), after.config.eggspansion)[p.personalWeatherOverride.cardIndex]?.name ?? null,
        }))
    : [];

  return {
    day: after.day,
    season: after.season,
    phase: after.phase,
    fromSeason: before.season,
    fromWeather: activeWeatherName(before),
    toWeather: activeWeatherName(after),
    discardedGrub,
    exchanges: exchangeEntries,
    flashFloodFired: exchangeApplies && !!activeWeatherEffect(before)?.onPhaseEnd?.()?.discardAllFood,
    seasonRolledOver,
    predatorLevelUps,
    personalCards,
  };
}

function App() {
  const [screen, setScreen] = useState(() => (remoteSession.isConfigured() && readStoredSessionCode() ? 'loading' : 'entry'));
  const [gameState, setGameState] = useState(null);
  const [error, setError] = useState(null); // before the game starts
  // During the game: { text, at, key }, a note about something that couldn't
  // be done (components/nudge.js).
  const [nudge, setNudge] = useState(null);
  const say = (text, at) => setNudge({ text, at, key: Math.random() });
  const refuse = (text) => say(text, wherePressed());
  const [dayEndPending, setDayEndPending] = useState(false);
  // { [playerId]: amount } — each player's own Egg Exchange amount for the
  // day-end dossier, synced via Firestore so it isn't just local state only
  // the submitting device ever reads (playtest-feedback.md 2026-09-14 "Egg
  // Exchange").
  const [pendingExchanges, setPendingExchangesState] = useState({});
  // The day-end reveal step's ledger data (README "dayEndReveal"), synced
  // alongside `state`/`dayEndPending` — null means the day-end overlay (if
  // showing at all) is still on the setup step. Dismissing the reveal is
  // deliberately NOT a synced write (see handleDismissDayEndReveal) — each
  // device dismisses on its own tap — so dismissedRevealKeyRef remembers
  // which reveal THIS device already dismissed, to stop the next unrelated
  // Firestore snapshot (which still carries the old dayEndPending/
  // dayEndReveal until the next real day-end opens) from resurrecting it.
  const [dayEndReveal, setDayEndReveal] = useState(null);
  const dismissedRevealKeyRef = useRef(null);
  const [pendingPick, setPendingPick] = useState(null);
  // A phone gets screens of its own (mobilePlay.js and the other mobile*.js)
  // instead of the board and its panels.
  const phone = usePhone();
  // Computer only: hides the left column. Local presentation state, not
  // synced.
  const [tableView, setTableView] = useState(false);
  // The How to Play reference — purely local presentation state, every
  // device opens its own copy, nothing to sync.
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [showEndGame, setShowEndGame] = useState(false);
  // A Predator or Grub inspected read-only (no attack armed) — design
  // mockup 6a's dossier doubling as a reference card. Separate from
  // pendingPick since it's a non-committal peek, not part of the action
  // state machine. { targetType: 'predator'|'grub', targetId } | null.
  const [inspectingTarget, setInspectingTarget] = useState(null);

  // Pieces to move on the table (smallMoves.js), oldest first. They play in
  // place on the board, over the top of whatever the player does next, and
  // wait only while something is covering the board.
  const [moveBatches, setMoveBatches] = useState([]);
  // null until the first real actionLog is seen, so a fresh page load or a
  // reconnect-after-refresh (which arrives with a whole backlog already in
  // it) doesn't replay every past roll's animation at once — only entries
  // added *after* that point count as "new."
  const seenStateRef = useRef(null);
  // Tells one roll or attack animation from the next.
  const animationKeyRef = useRef(0);
  // Full-screen scenes waiting to play (or playing), oldest first: attacks
  // and big moments (moments.js). Fed by comparing each version of the game
  // with the last one, so they play for everyone at the table, not just
  // whoever acted.
  const [sceneQueue, setSceneQueue] = useState([]);
  const startedSceneRef = useRef(null); // key of the scene now playing
  // What has already played. An action whose save timed out is taken back,
  // but may have landed after all and come back with the next update.
  const playedRef = useRef(new Set());
  function queueScenes(scenes) {
    const fresh = scenes.filter((s) => !playedRef.current.has(s.id));
    fresh.forEach((s) => playedRef.current.add(s.id));
    if (fresh.length > 0) setSceneQueue((queue) => [...queue, ...fresh.map((s) => ({ ...s, key: ++animationKeyRef.current }))]);
  }
  const { pace } = useEffects();
  // A layout effect, not a plain one: it runs before the browser paints, so
  // the finished board never flashes up ahead of the scene.
  useLayoutEffect(() => {
    if (!gameState) return;
    const before = seenStateRef.current;
    seenStateRef.current = gameState;
    if (before === null) return;
    const allNew = before.actionLog === gameState.actionLog ? [] : newLogEntries(before.actionLog, gameState.actionLog);
    const { attacks } = splitCombat(allNew);
    // Scenes and dice play in the order they're queued. Dice go first, so
    // that a roll is seen before what it set off (new weather, a last heart
    // lost), except after an attack, which is how that turn ended.
    if (attacks.length === 0) queueMoves(before);
    if (pace !== 'off') {
      const fights = attacks.map((a) => ({ ...a, kind: 'combat', id: `combat|${turnId(gameState)}|${attackId(gameState.actionLog, a.outcome)}` }));
      const moments = findMoments(before, gameState);
      // One action makes at most two attacks. More than that, or a whole day
      // gone by, means this device was away and is catching up: show only
      // the latest attack, and how the game ended if it did.
      if (fights.length > 2 || wasAway(before, gameState)) {
        setSceneQueue([]);
        queueScenes([...fights.slice(-1), ...moments.filter((m) => m.kind === 'ending')]);
      } else {
        queueScenes([...fights, ...moments]);
      }
    }
    if (attacks.length > 0) queueMoves(before);
  }, [gameState]);
  function queueMoves(before) {
    const step = readStep(before, gameState, playedRef.current);
    if (step?.reset) {
      setMoveBatches([]);
      releaseAll();
    } else if (step) {
      const moves = findSmallMoves(before, gameState, step, { showCombatRolls: pace === 'off' });
      pendingGains(moves).forEach((gain) => hold(...gain));
      if (moves.length > 0) {
        const key = ++animationKeyRef.current;
        setMoveBatches((queue) => [...queue, { key, moves }]);
      }
    }
  }
  useEffect(() => {
    if (gameState && pace !== 'off') upcomingArt(gameState).forEach(preload);
  }, [gameState]);

  // Session state — every game is a session now, no local hotseat mode.
  // sessionCode is restored from the URL/localStorage (see
  // readStoredSessionCode) so a refresh reconnects instead of losing the
  // game — the subscribe effect below takes it from there the same way it
  // handles a fresh join.
  const [sessionCode, setSessionCode] = useState(() => readStoredSessionCode());
  const [hostConfig, setHostConfig] = useState(null);
  const [seats, setSeats] = useState({});
  const [predators, setPredators] = useState(null);
  const [dealtChickens, setDealtChickens] = useState(null);
  const [chosenChicken, setChosenChicken] = useState({});
  // { [playerId]: Location } — set alongside chosenChicken at Lock In, for
  // chickens with mayChooseStartingLocation (Traveler/Free Range). Defaults
  // to 'Coop' for everyone else.
  const [startingLocations, setStartingLocations] = useState({});
  const [myPlayerId, setMyPlayerId] = useState(null);
  // Derived, not stored: joinAndClaimSeat always hands the host seat 'p1'
  // (the session doc has no seats yet when handleHost claims the first
  // one), so this is a stable fact about the seat itself rather than
  // something that needs its own state to survive a refresh.
  const isHost = myPlayerId === 'p1';
  // Carries the name from the entry screen into soloSetup — solo needs a
  // difficulty/Eggspansion step in between, so the name can't be used to
  // create+claim a seat until that step submits.
  const [pendingName, setPendingName] = useState(null);
  // True only for a session actually created via the solo-setup flow
  // (handleStartSolo) — NOT derivable from hostConfig.playerCount === 1,
  // since a host can also drop a real multiplayer lobby's flock size to 1
  // while still expecting the normal lobby + explicit Start Game tap.
  const [soloFlow, setSoloFlow] = useState(false);
  // Guards the solo auto-start effect against firing twice (mirrors
  // finalizingRef below, same rapid-double-snapshot concern).
  const soloStartingRef = useRef(false);

  const playerNames = Object.fromEntries(Object.entries(seats).map(([id, s]) => [id, s.name]));

  // Guards the host's "everyone's locked in, call createGame() and
  // publish it" step against firing twice from two rapid snapshot events.
  const finalizingRef = useRef(false);

  // Every change to the game goes through this queue (see saveQueue.js), and
  // every version of the game to show, saved or still saving, comes back out
  // of it through showView. One per session.
  const saveQueueRef = useRef(null);
  // True while this device is ending the game for everyone. It goes straight
  // to the entry screen, so the result shouldn't flash up on the way.
  const endingRef = useRef(false);
  function showView(view) {
    if (endingRef.current) return;
    setGameState(view.state);
    const reveal = view.dayEndReveal;
    const revealKey = reveal ? `${reveal.day}|${reveal.season}` : null;
    setDayEndReveal(reveal);
    setDayEndPending(dismissedRevealKeyRef.current && dismissedRevealKeyRef.current === revealKey ? false : view.dayEndPending);
    setPendingExchangesState(view.pendingExchanges);
    setScreen(view.state.gameOver ? 'gameOver' : 'game');
  }
  function showSaveError(e, outran) {
    setPendingPick(null);
    // The action truly didn't happen, so doing it again deserves its scene.
    if (outran) playedRef.current.clear();
    say(
      outran
        ? `Someone else acted first, so your last action didn’t count. ${plainProblem(e.message, playerNames, myPlayerId)} Check the board and try again.`
        : 'Your last action may not have saved. Check your connection, then check the board before trying it again.',
    );
  }
  useEffect(() => {
    if (!sessionCode) return undefined;
    const queue = createSaveQueue({
      save: (id, intent) => remoteSession.saveChange(sessionCode, id, intent),
      onView: showView,
      onError: showSaveError,
    });
    saveQueueRef.current = queue;
    return () => queue.close();
  }, [sessionCode]);

  // Single source of truth for screen routing once a session exists: every
  // snapshot re-derives which screen to show from the doc plus whether
  // *this device* has claimed a seat yet (myPlayerId is local/per-device,
  // everything else comes from the shared doc) — so a mid-flow refresh
  // recovers correctly the same way phase 8's game-screen sync did.
  useEffect(() => {
    if (!sessionCode) return undefined;
    const unsubscribe = remoteSession.subscribe(sessionCode, (doc) => {
      if (!doc) {
        // A saved code whose session is gone: nothing to wait for.
        setScreen((current) => (current === 'loading' ? 'entry' : current));
        return;
      }
      setHostConfig(doc.hostConfig ?? null);
      setSeats(doc.seats ?? {});
      setPredators(doc.predators ?? null);
      setDealtChickens(doc.dealtChickens ?? null);
      setChosenChicken(doc.chosenChicken ?? {});
      setStartingLocations(doc.startingLocations ?? {});

      // myPlayerId (React state) can lag one tick behind a join that just
      // succeeded, and is always null right after a page refresh — the
      // doc's snapshot can arrive before this device's own setMyPlayerId
      // call runs, or before it's ever run at all this page-load. Falling
      // back to the synchronous localStorage read (already written by the
      // Host/Join/Solo handler before setMyPlayerId, and durable across a
      // refresh unlike React state) avoids a spurious flash back to the
      // entry screen, and lets a refresh reconnect to a game already in
      // progress, not just a still-forming lobby/draft.
      const savedSeat = myPlayerId ?? remoteSession.getMySeat(sessionCode);
      if (!savedSeat) {
        // This device never claimed a seat in this session (a foreign/
        // stale link, or storage was cleared) — nothing to reconnect to.
        setScreen('entry');
        return;
      }
      if (!myPlayerId) setMyPlayerId(savedSeat);

      if (doc.state) {
        saveQueueRef.current.receive(viewFromDoc(doc));
        return;
      }

      if (!doc.predators) {
        // Solo skips the waiting-room lobby entirely — its one seat is
        // already filled the moment it's claimed, so jump straight to the
        // draft instead of rendering a lobby nobody else will ever join.
        // Gated on soloFlow (this device actually came from the solo-setup
        // step), not just a flock size of 1 — a real multiplayer lobby the
        // host shrinks to 1 player should still wait for an explicit Start.
        if (soloFlow && doc.hostConfig?.playerCount === 1 && !soloStartingRef.current) {
          soloStartingRef.current = true;
          startDraftFor(sessionCode, doc.hostConfig);
          return;
        }
        setScreen('lobby');
        return;
      }
      setScreen('chickenDraft');
    });
    return unsubscribe;
  }, [sessionCode, myPlayerId, soloFlow]);

  useEffect(() => {
    if (screen !== 'loading') return undefined;
    const timer = setTimeout(() => setScreen('entry'), RECONNECT_WAIT_MS);
    return () => clearTimeout(timer);
  }, [screen]);

  // The loading screen in index.html has done its job once there's a real
  // one behind it.
  useEffect(() => {
    const boot = document.getElementById('boot');
    boot.classList.add('is-leaving');
    setTimeout(() => boot.remove(), 450);
  }, []);

  const reactions = useReactions(sessionCode, myPlayerId);
  const { shown, doors } = useBarnDoors(screen);
  const { still, factor: motionPace } = useMotion();
  // Only for a device that just came through the draft, not for one
  // reconnecting to a game in progress.
  const [showFlockIntro, setShowFlockIntro] = useState(false);
  const previousScreenRef = useRef(screen);
  useLayoutEffect(() => {
    setShowFlockIntro(screen === 'game' && previousScreenRef.current === 'chickenDraft' && !still);
    previousScreenRef.current = screen;
  }, [screen]);

  // A screen change always means something already handled whatever error
  // (if any) led to it — an error banner should never survive into a
  // different screen (e.g. an old "session is full" message bleeding onto
  // the live game board).
  useEffect(() => {
    setError(null);
    setNudge(null);
  }, [screen]);

  // Once every seat has chosen a chicken, the host (only) builds the real
  // GameState and publishes it — every device (including this one) then
  // moves on via the snapshot handler above, same pattern as every other
  // state-producing step in this app.
  //
  // The `gameState` check matters beyond the obvious "don't redo finished
  // work": predators/dealtChickens/hostConfig/chosenChicken all stay
  // populated in the session doc forever once a game exists (nothing ever
  // clears them), and finalizingRef is a plain ref — it resets on every
  // page load same as any other component state. Without this check, the
  // host reloading mid-game (or after it's over) would re-run this whole
  // effect from that freshly-populated doc data and silently overwrite the
  // real, in-progress game with a brand-new createGame() call.
  useEffect(() => {
    if (!isHost || !predators || !dealtChickens || !hostConfig || finalizingRef.current || gameState) return;
    const seatIds = Object.keys(seats);
    if (seatIds.length < hostConfig.playerCount) return;
    if (!seatIds.every((id) => chosenChicken[id])) return;

    finalizingRef.current = true;
    try {
      const config = {
        players: seatIds.map((id) => ({
          id,
          chickenName: chosenChicken[id],
          startingLocation: startingLocations[id],
        })),
        difficulty: hostConfig.difficulty,
        eggspansion: hostConfig.eggspansion,
        rng: () => Math.random(),
        predators,
      };
      const created = createGame(config);
      const { state, dayEnd } = advanceToNextActor(created);
      // Never over the top of a game that already exists.
      remoteSession
        .saveChange(sessionCode, 'create', (view) => (view.state ? null : { state, dayEndPending: dayEnd }))
        .catch((e) => setError(e.message));
    } catch (e) {
      setError(e.message);
      finalizingRef.current = false; // allow a retry if this was transient
    }
  }, [isHost, predators, dealtChickens, hostConfig, seats, chosenChicken, startingLocations, sessionCode, gameState]);

  // Every path that changes the game routes through this. `change` gets the
  // current view and returns the parts that change; it runs again on the
  // latest saved game when the save goes out, so it must work from the view
  // it's handed. `gameState` inside one is only ever "what the player was
  // looking at", for checking that their choice still means the same thing.
  function submitChange(change) {
    try {
      saveQueueRef.current.submit(change);
      setNudge(null);
    } catch (e) {
      refuse(plainProblem(e.message, playerNames, myPlayerId));
    }
  }

  // Someone acting means the new day is under way, so a reveal still open on
  // other devices closes. A day-end prompt that's waiting for its answer
  // stays open: a card played from another seat doesn't answer it.
  function withRevealClosed(view, state) {
    return view.dayEndReveal && view.dayEndPending ? { state, dayEndPending: false } : { state };
  }

  function dispatch(action) {
    submitChange((view) => {
      assertSameChoice(gameState, view.state, action);
      return withRevealClosed(view, applyAction(view.state, action));
    });
  }

  function handleEndTurn() {
    setPendingPick(null);
    submitChange((view) => {
      assertSameTurn(gameState, view.state);
      // Clear any lingering reveal the moment a new day-end opens — `step`
      // in TurnControls is derived from dayEndReveal, so a stale one here
      // would show yesterday's ledger instead of today's setup step.
      // pendingExchanges too: an amount sent just as the last exchange closed
      // would otherwise count as this one's answer.
      const dayEndOpens = { dayEndPending: true, dayEndReveal: null, pendingExchanges: {} };
      if (isLastPlayerOfDay(view.state)) return dayEndOpens;
      const { state, dayEnd } = advanceToNextActor(endTurn(view.state));
      return dayEnd ? { state, ...dayEndOpens } : { state, dayEndPending: false };
    });
  }

  // playtest-feedback.md 2026-09-14 "End Turn/Cancel": clicking End Turn as
  // the day's last player immediately shows the day-end dossier (grub
  // discard + Egg Exchange) with no way back — an accidental click there
  // stranded the player. Safe to just flip dayEndPending back off: unlike
  // handleDayEndSubmit, nothing about turn/action state was ever touched
  // when it was set (see handleEndTurn above), so canceling restores
  // exactly the board the player was on, actions intact.
  function handleCancelDayEnd() {
    submitChange((view) => {
      assertSameTurn(gameState, view.state);
      return { dayEndPending: false };
    });
  }

  function handleDayEndSubmit({ discardSide, myEggs }) {
    const mine = myEggs ?? pendingExchanges[myPlayerId];
    submitChange((view) => {
      const before = view.state;
      assertSameTurn(gameState, before);
      assertSameGrub(gameState, before, discardSide);
      // Everyone's amounts as saved right now, not as this device last saw
      // them. My own comes with confirming the day, so that one is local.
      const amounts = mine === undefined ? view.pendingExchanges : { ...view.pendingExchanges, [myPlayerId]: mine };
      const exchanges = before.players
        .filter((p) => p.alive && amounts[p.id] > 0)
        .map((p) => ({ playerId: p.id, amount: Math.min(amounts[p.id], p.eggs) }));
      let s = advanceDay(before, { discardSide, exchanges });
      if (s.gameOver) {
        // Fall day 7 — advanceDay ends the game before the exchange block
        // ever runs, so there's no reveal to show; the outcome dossier
        // takes over instead (README "Fall day 7 — no day-end screen worth
        // designing").
        return { state: s, dayEndPending: false, dayEndReveal: null, pendingExchanges: {} };
      }
      const reveal = buildDayEndReveal(before, discardSide, exchanges, s);
      s = endTurn(s); // advanceDay doesn't reset currentPlayerIndex itself
      const { state } = advanceToNextActor(s);
      // The overlay stays up for the reveal step regardless of whether the
      // fresh day would itself immediately need another day-end prompt —
      // handleDismissDayEndReveal resolves that for real once the reveal
      // is dismissed, from whatever `state` looks like by then.
      return { state, dayEndPending: true, dayEndReveal: reveal, pendingExchanges: {} };
    });
  }

  // Local-only dismissal (README "Dismissal"): the reveal is informational
  // and nothing at the table waits on it, so tapping past it never writes
  // to Firestore — it just stops showing it on this device, and records
  // which reveal was dismissed so the snapshot handler above doesn't
  // reopen the same one from a later, unrelated write. Always clears
  // dayEndPending rather than recomputing it: isLastPlayerOfDay checks the
  // current actor's slot in turn order, not whether a turn has actually
  // been taken, so in a solo game (turnOrder.length === 1) it was always
  // true and reopened the day-end dossier before the player could act. If
  // a real new day-end has already happened elsewhere while this reveal
  // was up, the next Firestore snapshot (line ~415) reopens it correctly
  // from doc.dayEndPending.
  function handleDismissDayEndReveal() {
    dismissedRevealKeyRef.current = dayEndReveal ? `${dayEndReveal.day}|${dayEndReveal.season}` : null;
    setDayEndReveal(null);
    setDayEndPending(false);
  }

  // Turning over the new Weather Card in the day-end panel. Each device
  // flips its own.
  function handleWeatherFlip() {
    if (pace !== 'off') queueScenes([{ kind: 'weather', id: `weatherFlip|${gameState.season}|${gameState.day}`, state: gameState }]);
  }

  // Optimistic-local + fire-and-forget sync, same pattern as everywhere
  // else here — each player only ever writes their own key (see
  // remoteSession.setPendingExchange), so there's nothing to race.
  function handleSetExchangeAmount(playerId, amount) {
    setPendingExchangesState((prev) => ({ ...prev, [playerId]: amount }));
    remoteSession.setPendingExchange(sessionCode, playerId, amount).catch(() => say('Your eggs may not have been counted. Check your connection and choose again.'));
  }

  function handleUseExtraAction(playerId) {
    submitChange((view) => {
      assertSameTurn(gameState, view.state);
      return withRevealClosed(view, useExtraActionToken(view.state, playerId));
    });
  }

  // Host and Join both claim a seat as part of the same tap now — there's
  // no separate nameEntry screen anymore, so this does what
  // handleCreateLobby + handleSubmitName used to do together.
  async function handleHost(name) {
    try {
      const code = await remoteSession.createSession({ playerCount: 4, eggspansion: false, difficulty: 4 });
      const seatId = await remoteSession.joinAndClaimSeat(code, name);
      remoteSession.setMySeat(code, seatId);
      setMyPlayerId(seatId);
      persistSessionCode(code);
      setSessionCode(code); // the subscribe effect above takes it from here
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }

  async function handleJoinByCode(name, code) {
    try {
      await remoteSession.getSession(code); // validates the code exists before committing to it
      const existingSeat = remoteSession.getMySeat(code);
      const seatId = existingSeat ?? (await remoteSession.joinAndClaimSeat(code, name));
      if (!existingSeat) remoteSession.setMySeat(code, seatId);
      setMyPlayerId(seatId);
      persistSessionCode(code);
      setSessionCode(code);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }

  // Just remembers the name and moves to the difficulty/Eggspansion step —
  // the seat isn't claimed until that step submits (handleStartSolo).
  function handleGoToSoloSetup(name) {
    setPendingName(name);
    setScreen('soloSetup');
  }

  async function handleStartSolo(soloConfig) {
    try {
      setSoloFlow(true);
      const code = await remoteSession.createSession({ playerCount: 1, ...soloConfig });
      const seatId = await remoteSession.joinAndClaimSeat(code, pendingName);
      remoteSession.setMySeat(code, seatId);
      setMyPlayerId(seatId);
      persistSessionCode(code);
      setSessionCode(code);
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }

  // For good: gives up this device's seat as well. Used once a game is over
  // or ended, or to bail on a lobby you're stuck in.
  function quitSession() {
    if (sessionCode) remoteSession.clearMySeat(sessionCode);
    leaveSession();
  }

  // Stops the game on every device. Goes around the save queue because
  // there's nothing to show early: this device leaves once it's saved.
  async function endForAll() {
    endingRef.current = true;
    let timer;
    try {
      await Promise.race([
        remoteSession.saveChange(sessionCode, `end-${myPlayerId}`, ({ state }) =>
          state.gameOver ? null : { state: { ...state, gameOver: true, won: false, endedEarlyBy: myPlayerId }, dayEndPending: false },
        ),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Timed out')), END_GAME_TIMEOUT_MS);
        }),
      ]);
      quitSession();
    } finally {
      clearTimeout(timer);
      endingRef.current = false;
    }
  }

  // Forgets which session this device was in (localStorage + the URL) and
  // resets all session-derived state back to a clean slate — the shared
  // Firestore doc itself is untouched, so this only affects what *this*
  // device reconnects to on its next load, not the other seats. The seat
  // stays claimed, so joining with the same code picks the game back up.
  function leaveSession() {
    clearStoredSessionCode();
    setSessionCode(null);
    setHostConfig(null);
    setSeats({});
    setPredators(null);
    setDealtChickens(null);
    setChosenChicken({});
    setStartingLocations({});
    setMyPlayerId(null);
    setGameState(null);
    setSceneQueue([]);
    setMoveBatches([]);
    releaseAll();
    playedRef.current.clear();
    seenStateRef.current = null;
    setDayEndPending(false);
    setDayEndReveal(null);
    dismissedRevealKeyRef.current = null;
    setPendingPick(null);
    setInspectingTarget(null);
    setShowEndGame(false);
    setSoloFlow(false);
    setPendingName(null);
    soloStartingRef.current = false;
    finalizingRef.current = false;
    setError(null);
    setScreen('entry');
  }

  function handleUpdateHostConfig(partial) {
    const next = { ...hostConfig, ...partial };
    setHostConfig(next); // optimistic, the snapshot confirms it
    remoteSession.updateHostConfig(sessionCode, next).catch((e) => setError(e.message));
  }

  function handleToggleReady(ready) {
    remoteSession.setReady(sessionCode, myPlayerId, ready).catch((e) => setError(e.message));
  }

  // Parametrized so the solo auto-start path (inside the subscribe
  // callback, before hostConfig state has necessarily caught up) and the
  // multiplayer host's explicit Start Game tap can share it.
  function startDraftFor(code, cfg) {
    try {
      const seatIds = Array.from({ length: cfg.playerCount }, (_, i) => `p${i + 1}`);
      const rng = () => Math.random();
      const predatorSelection = randomizePredatorSelection(cfg.difficulty, cfg.eggspansion, rng);
      const dealt = dealChickenChoices(seatIds, cfg.eggspansion, rng);
      remoteSession.startDraft(code, predatorSelection, dealt).catch((e) => setError(e.message));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }

  function handleStartDraft() {
    startDraftFor(sessionCode, hostConfig);
  }

  function handleLockIn(chickenName, startingLocation) {
    remoteSession.lockInChicken(sessionCode, myPlayerId, chickenName, startingLocation).catch((e) => setError(e.message));
  }

  const endGameDialog = () =>
    showEndGame &&
    html`<${EndGameDialog}
      solo=${hostConfig?.playerCount === 1}
      code=${sessionCode}
      onLeave=${leaveSession}
      onQuit=${quitSession}
      onEndForAll=${gameState ? endForAll : null}
      onClose=${() => setShowEndGame(false)}
    />`;

  // Everything before the board shares one backdrop, so it keeps drifting
  // from screen to screen instead of starting over.
  const openingScreen = () => {
    if (shown === 'loading') return html`<${Loading} key="loading" text="Finding your flock…" />`;
    if (shown === 'entry') {
      return html`<${Entry} key="entry" onHost=${handleHost} onJoin=${handleJoinByCode} onSolo=${handleGoToSoloSetup} error=${error} />`;
    }
    if (shown === 'soloSetup') return html`<${SoloSetup} key="soloSetup" name=${localStorage.getItem('flockName') ?? 'You'} onStart=${handleStartSolo} onBack=${() => setScreen('entry')} error=${error} />`;
    if (shown === 'lobby') {
      return html`<${Lobby}
        key="lobby"
        role=${isHost ? 'host' : 'guest'}
        code=${sessionCode}
        hostConfig=${hostConfig}
        seats=${seats}
        myPlayerId=${myPlayerId}
        onUpdateHostConfig=${handleUpdateHostConfig}
        onStart=${handleStartDraft}
        onToggleReady=${handleToggleReady}
        onLeave=${quitSession}
        error=${error}
      />`;
    }
    return html`<${ChickenDraft}
      key="chickenDraft"
      predators=${predators}
      candidates=${dealtChickens[myPlayerId]}
      allCandidates=${dealtChickens}
      lockedIn=${chosenChicken[myPlayerId] ?? null}
      seatIds=${Array.from({ length: hostConfig.playerCount }, (_, i) => `p${i + 1}`)}
      seats=${seats}
      chosenChicken=${chosenChicken}
      myPlayerId=${myPlayerId}
      onLockIn=${handleLockIn}
      onLeave=${() => setShowEndGame(true)}
    />`;
  };

  if (shown !== 'game' && shown !== 'gameOver') {
    return html`
      <div class=${`opening ${still ? 'is-still' : ''}`} style=${{ '--pace': motionPace }}>
        <${Village} />
        ${openingScreen()}
        <${EffectsControls} />
        ${shown === 'chickenDraft' && endGameDialog()}
        ${doors && html`<${BarnDoors} phase=${doors} />`}
      </div>
    `;
  }

  // Whatever is playing right now, on top of everything else.
  // A scene waits for dice queued before it, unless it has already begun or
  // the dice are themselves waiting for a panel to close.
  const dayEndShowing = dayEndPending && !gameState.gameOver;
  const queuedScene = sceneQueue[0];
  const diceFirst =
    !showFlockIntro &&
    !dayEndShowing &&
    (!queuedScene || startedSceneRef.current !== queuedScene.key) &&
    moveBatches.some((b) => (!queuedScene || b.key < queuedScene.key) && b.moves.some((m) => m.kind === 'die'));
  const nextScene = diceFirst ? undefined : queuedScene;
  if (nextScene && !showFlockIntro) startedSceneRef.current = nextScene.key;
  const scene = () => {
    if (!nextScene || showFlockIntro) return null;
    const onDone = () => setSceneQueue((queue) => queue.filter((s) => s !== nextScene));
    return nextScene.kind === 'combat'
      ? html`<${CombatScene} key=${nextScene.key} state=${gameState} outcome=${nextScene.outcome} rolls=${nextScene.rolls} playerNames=${playerNames} onDone=${onDone} />`
      : html`<${MomentScene} key=${nextScene.key} moment=${nextScene} playerNames=${playerNames} fadesOut=${sceneQueue.length === 1} onDone=${onDone} />`;
  };

  // Reactions stay in reach while a scene plays, which is when people want
  // them most, and on the final result.
  const together = gameState.players.length > 1;
  const reactButton = () => together && html`<${ReactButton} reactions=${reactions} />`;
  const reactionLayer = (overScene) =>
    together &&
    html`
      ${overScene && html`<${ReactionRow} reactions=${reactions} floating />`}
      <${ReactionBubbles} bubbles=${reactions.bubbles} state=${gameState} playerNames=${playerNames} low=${overScene} />
    `;

  // The blow that ends the game gets to finish playing first. The result
  // waits behind the ending scene, which fades out onto it.
  if (screen === 'gameOver' && !diceFirst && (!nextScene || nextScene.kind === 'ending')) {
    const won = gameState.won;
    const endedBy = gameState.endedEarlyBy;
    const predatorsDefeated = gameState.predators.filter((p) => p.defeated).length;
    const survivors = gameState.players.filter((p) => p.alive).length;
    const poster = won || endedBy
      ? gameState.players.map((p) => ({ name: p.chickenName, art: chickenImagePath(p.chickenName, p.stage) }))
      : gameState.predators.filter((p) => !p.defeated && p.revealed).map((p) => ({ name: p.name, art: predatorImagePath(p.name, p.stage) }));
    return html`
      ${scene()}
      <div class="dossier-backdrop">
        <div class=${`dossier-panel kind-${won ? 'victory' : endedBy ? 'grub' : 'loss'}`}>
          <div class="dossier-header">
            <span class="dossier-eyebrow">Game over</span>
            <span class="dossier-title">${won ? 'Victory!' : endedBy ? 'Ended Early' : 'Defeat'}</span>
            <span class="dossier-subtitle">${gameState.season} · Day ${gameState.day}</span>
          </div>

          <div class="dossier-body">
            <div class="dossier-portrait-col">
              <div class="dossier-portrait-plate">
                <div class="dossier-portrait-art outcome-poster">
                  ${poster.length === 0 && html`<span class="dossier-outcome-icon"><${Icon} name="grave" size=${64} /></span>`}
                  ${poster.map(
                    (p) => html`<span key=${p.name}><span class="monogram">${monogram(p.name)}</span>
                      <img src=${p.art} alt=${p.name} onError=${(e) => { e.currentTarget.style.display = 'none'; }} /></span>`,
                  )}
                </div>
                <div class="dossier-portrait-label">${won ? 'All Predators Defeated' : endedBy ? 'The Flock' : 'The Flock Has Fallen'}</div>
              </div>
              <div class="dossier-stat-row">
                <div class="dossier-stat">
                  <div class="dossier-label">Predators defeated</div>
                  <div class="dossier-stat-value">${predatorsDefeated}/${gameState.predators.length}</div>
                </div>
                <div class="dossier-stat">
                  <div class="dossier-label">Players alive</div>
                  <div class="dossier-stat-value">${survivors}/${gameState.players.length}</div>
                </div>
              </div>
            </div>

            <div class="dossier-detail-col">
              <div class="dossier-section">
                <span class="dossier-section-title">${won || endedBy ? 'Result' : 'Cause'}</span>
                <div class="dossier-flavor-text">
                  ${endedBy ? `${playerNames[endedBy] ?? endedBy} ended this game before it was finished.` : endingText(gameState)}
                </div>
              </div>

              <div class="dossier-divider"></div>

              <div class="dossier-section">
                <span class="dossier-section-title">Final flock</span>
                ${gameState.players.map(
                  (p) => html`
                    <div key=${p.id} class="dossier-flavor-text">
                      ${playerNames[p.id] ?? p.id} — ${p.chickenName} · Stage ${p.stage}
                      ${p.alive ? html` — ${p.health}/${p.maxHealth} health` : html` — fallen`}
                    </div>
                  `,
                )}
              </div>
            </div>
          </div>

          <div class="dossier-footer outcome-footer">
            ${together && html`<${ReactionRow} reactions=${reactions} />`}
            <div class="dossier-spacer"></div>
            <button type="button" class="dossier-btn-confirm" onClick=${quitSession}>Leave game</button>
          </div>
        </div>
      </div>
      ${reactionLayer(!!nextScene)}
    `;
  }

  const currentPlayerId = gameState.turnOrder[gameState.currentPlayerIndex];
  const currentPlayer = gameState.players.find((p) => p.id === currentPlayerId);
  // The device's own seat — what "my board"/"you are here" means. Distinct
  // from currentPlayer (whoever's turn it is): the action bar stays tied to
  // currentPlayer (only the active player can act, so that's the right
  // stats/caps to build buttons from), but every display-only panel (dock,
  // board location, mobile strip/HERE card, player sheet) should always
  // show *my* player, not whoever's turn it happens to be — previously
  // these all used currentPlayer, so during a teammate's turn a device
  // would show their board/location as if it were your own (playtest-
  // feedback.md, 2026-08-19 "Multi-Player Board" / "Mobile Health
  // Discrepancy" entries). Falls back to currentPlayer if myPlayerId isn't
  // a real seat (local/no-session contexts, same tolerance canAct already has).
  const myPlayer = gameState.players.find((p) => p.id === myPlayerId) ?? currentPlayer;
  // Full history, newest first.
  // An attack's own action entry says less than the outcome logged just
  // before it, so only games started before outcomes existed still show it.
  const recentLog = gameState.actionLog
    .filter((a, i, log) => !(/^attack(WithCompanion)?$/.test(a.type) && log[i - 1]?.type === 'combatOutcome'))
    .filter((a) => formatLogEntry(a, playerNames))
    .reverse();

  // The desktop rail's `actionsSlot`. The phone shows only its special
  // abilities (mobilePlay.js), hence a function rather than a vnode.
  const actionBar = () => html`<${ActionBar}
    state=${gameState}
    player=${currentPlayer}
    dispatch=${dispatch}
    onRefuse=${refuse}
    pendingPick=${pendingPick}
    setPendingPick=${setPendingPick}
    myPlayerId=${myPlayerId}
    displayName=${playerNames[currentPlayer.id] ?? currentPlayer.id}
    playerNames=${playerNames}
  />`;

  // Desktop left rail (design 7a) — the player's own board, always myPlayer,
  // with the action grid / special abilities / End Turn wired to whoever's
  // turn it currently is (currentPlayer) exactly like the old dockPanel()+
  // actionBar() split did.
  const sidebarPanel = () => html`<${PlayerPanel}
    player=${myPlayer}
    currentPlayer=${currentPlayer}
    state=${gameState}
    dispatch=${dispatch}
    onRefuse=${refuse}
    setPendingPick=${setPendingPick}
    myPlayerId=${myPlayerId}
    displayName=${playerNames[myPlayer.id] ?? myPlayer.id}
    playerNames=${playerNames}
    onEndTurn=${handleEndTurn}
    onUseExtraAction=${() => handleUseExtraAction(currentPlayer.id)}
    actionsSlot=${currentPlayer.pendingProductionReveal
      ? html`<${ProductionReveal} player=${currentPlayer} dispatch=${dispatch} myPlayerId=${myPlayerId} />`
      : actionBar()}
  />`;

  // Picking something on the board. `ask` is what the board says; `placePick`
  // is set when it's one of the places. Being thrown out comes before
  // anything else, and there's no way around it.
  const cancel = () => setPendingPick(null);
  function boardPick() {
    if (myPlayer.alive && myPlayer.pendingForcedRelocation) {
      return {
        ask: { title: 'Weasma and Clawnk forced you out!', sub: 'Click where you land.' },
        placePick: { from: myPlayer.location, onPick: (destination) => dispatch({ type: 'completeForcedRelocation', playerId: myPlayer.id, destination }) },
      };
    }
    if (pendingPick?.type === 'move' || pendingPick?.type === 'place') {
      const free = pendingPick.type === 'place';
      const mover = gameState.players.find((p) => p.id === (free ? pendingPick.moverId : pendingPick.playerId));
      // Weather stops Move actions, including the free one from a Bonus Card.
      // Other free relocations, like Secret Tunnels, ignore it.
      const weatherStops = !free || pendingPick.action.type === 'useFreeMoveGrant';
      const shut = (place) => {
        const weather = shutBy(gameState, mover, place);
        return weather && (mover.location === 'Coop' ? `You can’t leave the Coop while ${weather} lasts.` : `You can’t go to ${place} while ${weather} lasts.`);
      };
      return {
        ask: { title: free ? pendingPick.title : 'Where to?', sub: free ? pendingPick.sub : 'Click a place. It takes 1 action.', onCancel: cancel },
        placePick: {
          from: mover.location,
          closed: weatherStops ? shut : undefined,
          onPick: (destination) => {
            dispatch(free ? { ...pendingPick.action, destination } : { type: 'move', playerId: mover.id, destination });
            cancel();
          },
        },
      };
    }
    if (pendingPick?.step === 'target') {
      return {
        ask: {
          title: pendingPick.type === 'cardTarget' ? 'Use it on what?' : 'Attack what?',
          sub: pendingPick.actionType === 'useGasMask' ? 'Click a Predator where you are.' : 'Click a Predator or a Grub.',
          onCancel: cancel,
        },
      };
    }
    return {};
  }

  // Predator/Grub dossier (design mockup 6a): either committing (Attack
  // armed, a target was just clicked — the dossier is itself the confirm
  // step) or a read-only inspect (nothing armed, just peeking at a
  // reference card). At most one of these is ever true.
  const dossierCommitting = pendingPick?.type === 'attack' && pendingPick.step === 'dossier';
  const dossierTargetType = dossierCommitting ? pendingPick.targetType : inspectingTarget?.targetType;
  const dossierTargetId = dossierCommitting ? pendingPick.targetId : inspectingTarget?.targetId;

  return html`
    <div class="game">
      ${showFlockIntro && html`<${FlockIntro} state=${gameState} playerNames=${playerNames} onDone=${() => setShowFlockIntro(false)} />`}
      ${scene()}
      <${TableMoves}
        batches=${moveBatches}
        waiting=${!!nextScene || showFlockIntro || dayEndShowing}
        state=${gameState}
        playerNames=${playerNames}
        myPlayerId=${myPlayer.id}
        onDone=${(batch) => setMoveBatches((queue) => queue.filter((b) => b !== batch))}
      />
      ${nudge && html`<${Nudge} key=${nudge.key} text=${nudge.text} at=${nudge.at} onClose=${() => setNudge(null)} />`}
      ${dossierTargetId &&
      html`<${phone ? MobileTarget : TargetDossier}
        key=${`${dossierTargetType}-${dossierTargetId}`}
        state=${gameState}
        dispatch=${dispatch}
        pendingPick=${pendingPick}
        setPendingPick=${setPendingPick}
        myPlayerId=${myPlayerId}
        playerNames=${playerNames}
        targetType=${dossierTargetType}
        targetId=${dossierTargetId}
        committing=${dossierCommitting}
        onClose=${() => (dossierCommitting ? setPendingPick(null) : setInspectingTarget(null))}
      />`}
      ${gameState.pendingRollPick && !nextScene && !showFlockIntro &&
      html`<${RollPicker} key=${gameState.pendingRollPick.draws.join()} state=${gameState} dispatch=${dispatch} playerNames=${playerNames} myPlayerId=${myPlayerId} />`}
      ${pendingPick?.type === 'drawTwoKeepOne' &&
      html`<${ForesightPicker} state=${gameState} dispatch=${dispatch} pendingPick=${pendingPick} setPendingPick=${setPendingPick} myPlayerId=${myPlayerId} />`}
      ${dayEndShowing &&
      html`<${phone ? MobileDayEnd : TurnControls}
        state=${gameState}
        onSubmitDayEnd=${handleDayEndSubmit}
        onCancel=${handleCancelDayEnd}
        myPlayerId=${myPlayerId}
        playerNames=${playerNames}
        pendingExchanges=${pendingExchanges}
        onSetExchangeAmount=${handleSetExchangeAmount}
        dayEndReveal=${dayEndReveal}
        onDismissReveal=${handleDismissDayEndReveal}
        onWeatherFlip=${handleWeatherFlip}
        onEndGame=${() => setShowEndGame(true)}
      />`}

      ${showHowToPlay && html`<${HowToPlay} onClose=${() => setShowHowToPlay(false)} />`}
      ${endGameDialog()}

      ${phone
        ? html`<${MobilePlay}
            state=${gameState}
            dispatch=${dispatch}
            pendingPick=${pendingPick}
            setPendingPick=${setPendingPick}
            myPlayerId=${myPlayerId}
            playerNames=${playerNames}
            myPlayer=${myPlayer}
            currentPlayer=${currentPlayer}
            onEndTurn=${handleEndTurn}
            onUseExtraAction=${() => handleUseExtraAction(currentPlayer.id)}
            recentLog=${recentLog}
            formatLogEntry=${formatLogEntry}
            onInspectTarget=${(targetType, targetId) => setInspectingTarget({ targetType, targetId })}
            onShowHowToPlay=${() => setShowHowToPlay(true)}
            actionBarFactory=${actionBar}
            reactions=${reactions}
            onEndGame=${() => setShowEndGame(true)}
          />`
        : html`
          <${TopBar}
            state=${gameState}
            myPlayerId=${myPlayer.id}
            playerNames=${playerNames}
            reactButton=${reactButton()}
            tableView=${tableView}
            onTableView=${() => setTableView((v) => !v)}
            onHowToPlay=${() => setShowHowToPlay(true)}
            onEndGame=${() => setShowEndGame(true)}
          />
          <div class="gs-mid">
            ${!tableView && html`<div class="gs-side-panel">${sidebarPanel()}</div>`}
            <div class="gs-board">
              <${Board}
                state=${gameState}
                dispatch=${dispatch}
                pendingPick=${pendingPick}
                setPendingPick=${setPendingPick}
                ...${boardPick()}
                onRefuse=${refuse}
                playerNames=${playerNames}
                hereLocation=${myPlayer.location}
                onInspectTarget=${(targetType, targetId) => setInspectingTarget({ targetType, targetId })}
              >
                <${BoardStrip} state=${gameState} lines=${recentLog.map((a) => formatLogEntry(a, playerNames))} />
              <//>
            </div>
          </div>
          `}
      <${TurnCue} state=${gameState} myPlayerId=${myPlayerId} ready=${!nextScene && !showFlockIntro && !dayEndPending} />
      <${Ambience} season=${gameState.season} weather=${activeWeatherName(gameState, myPlayer.id)} hushed=${!!nextScene || showFlockIntro} />
      ${reactionLayer(!!nextScene && !showFlockIntro)}
    </div>
  `;
}

render(html`<${App} />`, document.getElementById('app'));
