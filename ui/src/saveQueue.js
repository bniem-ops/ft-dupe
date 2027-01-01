// Keeps two people acting at the same moment from erasing each other.
//
// Every change to a game is an "intent": a function that takes the shared
// game as it stands and returns what changes. It runs once right away, so
// the tap feels instant, and again inside the database transaction, against
// whatever is saved by then. If someone else got in first, their change is
// already in the game the intent runs on, so both survive.
//
// Pure logic: no DOM, no Firestore and no rules, so it can be unit tested.
// The transaction itself is remoteSession.saveChange.
//
// A "view" is the shared part of a session document:
// { rev, state, dayEndPending, dayEndReveal, pendingExchanges }

const SAVE_TIMEOUT_MS = 20000;

// Gives an intent the same dice every time it runs, so a retry can't swap
// the roll the player just watched for a different one.
export function withFixedRolls(intent, random = Math.random) {
  const rolls = [];
  return (view) => {
    let next = 0;
    const rng = () => {
      if (next === rolls.length) rolls.push(random());
      return rolls[next++];
    };
    const changes = intent({ ...view, state: { ...view.state, config: { ...view.state.config, rng } } });
    if (!changes?.state) return changes;
    return { ...changes, state: { ...changes.state, config: { ...changes.state.config, rng: () => random() } } };
  };
}

// save(id, intent) must run `intent` on the latest saved view, store the
// result and resolve to the new view. onView gets every view to show.
// onError gets (error, outran): outran is true when the change was no
// longer possible because of what someone else did first.
export function createSaveQueue({ save, onView, onError, timeoutMs = SAVE_TIMEOUT_MS }) {
  let saved = null; // newest view known to be in the database
  let shown = null; // `saved` plus this device's changes still being saved
  const waiting = [];
  let saving = false;
  let closed = false;

  function show(view) {
    shown = view;
    onView(view);
  }

  async function saveWaiting() {
    if (saving) return;
    saving = true;
    while (waiting.length > 0 && !closed) {
      const { id, intent } = waiting[0];
      let outran = false;
      let timer;
      const checked = (view) => {
        try {
          return intent(view);
        } catch (e) {
          outran = true;
          throw e;
        }
      };
      try {
        const result = await Promise.race([
          save(id, checked),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('Timed out')), timeoutMs);
          }),
        ]);
        // The listener may already have delivered something newer.
        if (!saved || result.rev > saved.rev) saved = result;
        waiting.shift();
      } catch (e) {
        // Anything tapped after this was built on it, so drop those too
        // rather than, say, ending a turn whose attack never happened.
        waiting.length = 0;
        if (!closed) onError(e, outran);
      } finally {
        clearTimeout(timer);
      }
    }
    saving = false;
    if (!closed) show(saved);
  }

  return {
    // A view arriving from the database. While this device is still saving,
    // it's held back so the board doesn't flick to before the tap.
    receive(view) {
      if (closed || (saved && view.rev < saved.rev)) return;
      saved = view;
      if (waiting.length === 0) show(view);
    },
    // Throws straight away if the change isn't allowed on the board as shown.
    submit(rawIntent) {
      const intent = withFixedRolls(rawIntent);
      const changes = intent(shown);
      if (!changes) return;
      waiting.push({ id: Math.random().toString(36).slice(2, 12), intent });
      show({ ...shown, ...changes });
      saveWaiting();
    },
    close() {
      closed = true;
    },
  };
}

const turnOf = (state) => `${state.season}|${state.day}|${state.currentPlayerIndex}`;

export function assertSameTurn(seen, now) {
  if (turnOf(seen) !== turnOf(now)) throw new Error('That turn is already over');
}

export function assertSameGrub(seen, now, side) {
  if (seen.grubDecks[side].faceUp?.cardId !== now.grubDecks[side].faceUp?.cardId) {
    throw new Error('That Grub is no longer there');
  }
}

// Actions name cards by position and Grubs by side, so the same action can
// mean something else once the table has moved on. Lists what the player was
// actually looking at when they chose.
function chosenThings(state, action) {
  const player = state.players.find((p) => p.id === action.playerId);
  const things = [];
  if (action.cardHandIndex != null) things.push(player.bonusCardHand[action.cardHandIndex]);
  if (action.grubHandIndex != null) things.push(player.grubHand[action.grubHandIndex]?.cardId);
  if (action.grubShieldIndex != null) things.push(player.grubHand[action.grubShieldIndex]?.cardId);
  if (action.discardExtraCardIndex != null) {
    // Points into the player's own hand (after the played card leaves it)
    // or a teammate's, depending on the card.
    const teammate = state.players.find((p) => p.id === action.targetPlayerId);
    things.push(player.bonusCardHand, teammate?.bonusCardHand);
  }
  if (action.targetType === 'grub') things.push(state.grubDecks[action.targetId]?.faceUp?.cardId);
  if (action.targetType === 'predator') {
    const predator = state.predators.find((p) => p.name === action.targetId);
    things.push(predator?.defeated, predator?.stage);
  }
  if (action.type === 'drawTwoKeepOne') things.push(state.bonusDeck.drawPile.slice(0, 2));
  if (action.type === 'attackDiscardedGrub') things.push(state.grubDecks[action.side].discard[action.discardIndex]);
  if (action.type === 'resolveProductionReveal') things.push(player.pendingProductionReveal);
  if (action.type === 'pickPredatorRoll') things.push(state.pendingRollPick);
  return canonical(things);
}

export function assertSameChoice(seen, now, action) {
  if (chosenThings(seen, action) !== chosenThings(now, action)) throw new Error('What you picked has changed');
}

// JSON with sorted keys: Firestore hands maps back in its own key order.
export function canonical(value) {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
}

// Names one attack in the log: what happened, and which one it is if the
// same thing has happened before. The same attack gets the same name on a
// later read of the log, even with other people's actions in between.
export function attackId(log, outcome) {
  const key = canonical(outcome);
  let count = 0;
  for (const entry of log) {
    if (entry.type === 'combatOutcome' && canonical(entry) === key) count++;
    if (entry === outcome) break;
  }
  return `${key}#${count}`;
}

// The entries of `log` that aren't in `seen`. Not just "whatever is past the
// old length": when a save lands on top of someone else's, their entries
// slot in ahead of ones this device has already played.
export function newLogEntries(seen, log) {
  const counts = new Map();
  for (const entry of seen) {
    const key = canonical(entry);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return log.filter((entry) => {
    const key = canonical(entry);
    const left = counts.get(key) ?? 0;
    if (left > 0) counts.set(key, left - 1);
    return left === 0;
  });
}
