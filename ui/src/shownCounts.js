// Lets a number on the board wait for the piece that changes it: the food
// count ticks up as each grain lands, not when the button is pressed. The
// game state is never held back, only how these few numbers are drawn.
import { useState, useEffect } from 'preact/hooks';

const held = new Map(); // "p1|food" -> how much of it is still in the air
const listeners = new Set();
const changed = () => listeners.forEach((notify) => notify((n) => n + 1));

export function hold(playerId, what, amount) {
  const key = `${playerId}|${what}`;
  held.set(key, (held.get(key) ?? 0) + amount);
  changed();
}

export function release(playerId, what, amount) {
  const key = `${playerId}|${what}`;
  const left = (held.get(key) ?? 0) - amount;
  if (left > 0) held.set(key, left);
  else held.delete(key);
  changed();
}

export function releaseAll() {
  held.clear();
  changed();
}

// The player as the board should draw them right now.
export function useShownPlayer(player) {
  const [, rerender] = useState(0);
  useEffect(() => {
    listeners.add(rerender);
    return () => listeners.delete(rerender);
  }, []);
  const shown = (what) => Math.max(0, player[what] - (held.get(`${player.id}|${what}`) ?? 0));
  return { food: shown('food'), eggs: shown('eggs'), health: shown('health') };
}
