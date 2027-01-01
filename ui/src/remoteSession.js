// Firestore-backed session sync for remote play (docs/engine-plan.md). No
// local hotseat mode — every game is a session, joined by a 4-char code.
//
// Design: no server-side reducer. Every device runs the same engine calls
// it already runs locally (createGame/applyAction/endTurn/advanceDay);
// this module only ships the resulting state to sessions/{code} and
// delivers everyone's snapshots back via onSnapshot. Shared write access
// (any device with the code can write) per the resolved trust-model
// question — no security rules beyond that.
//
// Two kinds of write go through a Firestore transaction, because two
// devices doing them at once would otherwise silently erase one: claiming a
// lobby seat (joinAndClaimSeat) and changing the game itself (saveChange).
// Everything else only ever touches a field that one person owns.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js';
import {
  initializeFirestore, doc, setDoc, updateDoc, getDoc, onSnapshot, runTransaction,
} from 'https://www.gstatic.com/firebasejs/10.13.0/firebase-firestore.js';

import { syncWeatherHealth } from './engine.js';

const cfg = window.FLOCK_FIREBASE_CONFIG;
const configured = !!(cfg && cfg.apiKey && cfg.apiKey !== 'YOUR_API_KEY');
let db = null;
// playtest-feedback.md 2026-09-14 "Grub Card Slug Effect": playing a card
// whose CardEffect doesn't need every param (most of them) leaves the
// unused fields as literal `undefined` in the dispatched action object
// (playerPanel.js's PlayCardControls/RailPlayPrompt build params that way
// on purpose, one flag per shape). That action rides along in
// state.actionLog, which toSyncedState below ships to Firestore as-is —
// and the Firestore SDK rejects any `undefined` field value in a setDoc
// unless told not to, throwing after the local engine effect had already
// applied (hence "the heart still healed" in that report). Rather than
// chase every params-builder call site, tell Firestore to just drop
// undefined fields, same as JSON.stringify already would.
function getDb() {
  if (!configured) return null;
  if (!db) db = initializeFirestore(initializeApp(cfg), { ignoreUndefinedProperties: true });
  return db;
}

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no ambiguous chars (0/O, 1/I/L)
function genCode() {
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

// config.rng/config.hooks are functions — not JSON-serializable, and
// don't need to be shared: a roll's *outcome* is already baked into the
// resulting state, so each device just keeps using its own local rng for
// whatever it rolls next. actionLog rides along (the right rail's log
// panel reads gameState.actionLog) capped at 500 entries as a defensive
// margin against Firestore's 1MiB doc cap — a full 3-season game is at
// most a few hundred actions, so this is well above what a real game
// needs, not a rolling window that'd actually trim live play.
export function toSyncedState(state) {
  const { players, difficulty, eggspansion, predators } = state.config;
  return { ...state, actionLog: state.actionLog.slice(-500), config: { players, difficulty, eggspansion, predators } };
}

export function fromSyncedDoc(syncedState) {
  // The sync corrects games saved before weather health was part of a
  // Predator's own health; for any other it changes nothing.
  return syncWeatherHealth({ ...syncedState, config: { ...syncedState.config, rng: () => Math.random() } });
}

async function createSession(hostConfig) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  const code = genCode();
  await setDoc(doc(database, 'sessions', code), {
    createdAt: Date.now(),
    hostConfig, // { playerCount, difficulty, eggspansion }
    seats: {}, // { [playerId]: { name } }, filled in by joinAndClaimSeat
    predators: null, // { regular: [n,n,n], boss } — set once, at Start Game
    dealtChickens: null, // { [playerId]: [name, name] } — set alongside predators
    chosenChicken: {}, // { [playerId]: name } — filled in as each player locks in
    startingLocations: {}, // { [playerId]: Location } — set alongside chosenChicken, for chickens with mayChooseStartingLocation (Traveler, Free Range)
    state: null, // synced GameState — set once every seat has chosenChicken
    dayEndPending: false,
    dayEndReveal: null, // day-end overlay's reveal-step ledger — see viewFromDoc below
    pendingExchanges: {}, // { [playerId]: amount } — see setPendingExchange below
  });
  return code;
}

async function getSession(code) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  const snap = await getDoc(doc(database, 'sessions', code));
  if (!snap.exists()) throw new Error(`No session found for code ${code}`);
  return snap.data();
}

// Claims the first open p1..pN seat for `name`, atomically. Throws if the
// session doesn't exist, is already full, or has already started (a game
// in progress shouldn't gain a new seat mid-draft/mid-play).
async function joinAndClaimSeat(code, name) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  const ref = doc(database, 'sessions', code);
  return runTransaction(database, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error(`No session found for code ${code}`);
    const data = snap.data();
    if (data.predators) throw new Error('This game has already started');
    const seats = data.seats ?? {};
    let seatId = null;
    for (let i = 1; i <= data.hostConfig.playerCount; i++) {
      const candidate = `p${i}`;
      if (!seats[candidate]) {
        seatId = candidate;
        break;
      }
    }
    if (!seatId) throw new Error('This session is full');
    transaction.update(ref, { [`seats.${seatId}`]: { name } });
    return seatId;
  });
}

// Host-only, called once at Start Game: predators are already randomized
// and chickens already dealt by the time this is called (see setup.ts's
// randomizePredatorSelection/dealChickenChoices), this just publishes both
// so every device's snapshot listener moves them into the chicken draft.
async function startDraft(code, predators, dealtChickens) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  await setDoc(doc(database, 'sessions', code), { predators, dealtChickens }, { merge: true });
}

// Each player only ever writes their own key here, so no transaction is
// needed — two different players never race on the same field. Written
// together since they're both decided at the same Lock In tap — startingLocation
// defaults to 'Coop' (the ability-gated check in setup.ts's createPlayer is a
// no-op for 'Coop' regardless of whether the chicken actually has
// mayChooseStartingLocation, so it's always safe to write).
async function lockInChicken(code, playerId, chickenName, startingLocation = 'Coop') {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  await updateDoc(doc(database, 'sessions', code), {
    [`chosenChicken.${playerId}`]: chickenName,
    [`startingLocations.${playerId}`]: startingLocation,
  });
}

// Host-only, called live as they adjust flock size/Eggspansion/difficulty in
// the lobby (phase 5b) — hostConfig is no longer write-once at creation.
// Only the host ever writes it, so there's nothing to race against.
async function updateHostConfig(code, hostConfig) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  await setDoc(doc(database, 'sessions', code), { hostConfig }, { merge: true });
}

// Advisory only (never gates Start Game) — each player only ever writes
// their own key, same non-racing reasoning as lockInChicken.
async function setReady(code, playerId, ready) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  await updateDoc(doc(database, 'sessions', code), { [`seats.${playerId}.ready`]: ready });
}

// The parts of a session document that change during play.
//
// dayEndPending rides alongside `state` rather than being derived from it —
// it's transient UI-flow state (has this device finished the day's last
// player's turn and is now waiting on the Egg Exchange/Grub-discard
// prompt?), not something recoverable from GameState alone (currentPlayerIndex
// stays "last player" for that player's whole turn, not just its end).
// `dayEndReveal` (design_handoff_day_end/README.md), the day-end overlay's
// second step's ledger data, is the same kind of thing.
//
// `rev` counts saves. Games started before it existed count as 0.
export function viewFromDoc(data) {
  return {
    rev: data.rev ?? 0,
    state: data.state ? fromSyncedDoc(data.state) : null,
    dayEndPending: !!data.dayEndPending,
    dayEndReveal: data.dayEndReveal ?? null,
    pendingExchanges: data.pendingExchanges ?? {},
  };
}

// The only way the game itself gets written. Runs `change` on the game as
// saved right now, not as this device last saw it, and stores the result.
// If another device saves in between, Firestore throws the attempt away and
// runs `change` again on the newer game, so neither one is lost.
// `change(view)` returns the fields to change, or null to leave it alone.
//
// recentSaves is for bad connections: when a save lands but the reply
// doesn't, the SDK tries again, and without this the action would count
// twice.
async function saveChange(code, saveId, change) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  const ref = doc(database, 'sessions', code);
  return runTransaction(database, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error(`No session found for code ${code}`);
    const data = snap.data();
    const view = viewFromDoc(data);
    const recentSaves = data.recentSaves ?? [];
    if (recentSaves.includes(saveId)) return view;
    const changes = change(view);
    if (!changes) return view;
    const rev = view.rev + 1;
    const payload = { ...changes, rev, recentSaves: [...recentSaves, saveId].slice(-20) };
    if (changes.state) payload.state = toSyncedState(changes.state);
    transaction.update(ref, payload);
    return { ...view, ...changes, rev };
  });
}

// playtest-feedback.md 2026-09-14 "Egg Exchange": the day-end Egg Exchange
// used to be plain per-device useState inside TurnControls — only the
// device that actually clicked Confirm ever sent anything, so any other
// player typing an amount into their own row was editing state nobody read.
// Each player now writes their own amount here as they type (their own key
// only, so no two players ever race on the same field), and the day's last
// player's Confirm reads this synced map instead of fabricating it from
// local-only state that only reflected their own edits.
async function setPendingExchange(code, playerId, amount) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  await updateDoc(doc(database, 'sessions', code), { [`pendingExchanges.${playerId}`]: amount });
}

function subscribe(code, callback) {
  const database = getDb();
  if (!database) return () => {};
  return onSnapshot(doc(database, 'sessions', code), (snap) => {
    callback(snap.exists() ? snap.data() : null);
  });
}

// Quick reactions live in their own document next to the game's, on purpose.
// A save that finds the game's document changed underneath it has to start
// again, so a flurry of claps in there could hold up or even fail a move.
// The name still fits the sessions/{code} access rule, so the database needs
// no setup. Each player only ever writes their own key: their latest one.
const reactionsDoc = (database, code) => doc(database, 'sessions', `${code}-reactions`);

async function sendReaction(code, playerId, reaction) {
  const database = getDb();
  if (!database) throw new Error('Firebase not configured');
  await setDoc(reactionsDoc(database, code), { [playerId]: reaction }, { merge: true });
}

// Only passes on what the database has confirmed, so the first call is
// reliably "what was already there". If it can't be read, the game simply
// goes on without reactions.
function subscribeReactions(code, callback) {
  const database = getDb();
  if (!database) return () => {};
  return onSnapshot(
    reactionsDoc(database, code),
    { includeMetadataChanges: true },
    (snap) => {
      if (!snap.metadata.fromCache) callback(snap.data() ?? {});
    },
    () => {},
  );
}

function getMySeat(code) {
  return localStorage.getItem(`flockSeat:${code}`);
}

function setMySeat(code, playerId) {
  localStorage.setItem(`flockSeat:${code}`, playerId);
}

function clearMySeat(code) {
  localStorage.removeItem(`flockSeat:${code}`);
}

export const remoteSession = {
  isConfigured: () => configured,
  createSession,
  getSession,
  joinAndClaimSeat,
  updateHostConfig,
  setReady,
  startDraft,
  lockInChicken,
  saveChange,
  setPendingExchange,
  subscribe,
  sendReaction,
  subscribeReactions,
  getMySeat,
  setMySeat,
  clearMySeat,
};
