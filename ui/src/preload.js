// Fetching art before it's needed, so a scene never opens on a blank card.
import { chickenStage, parseIntField } from './engine.js';
import { chickenImagePath } from './chickenArt.js';
import { predatorImagePath } from './predatorArt.js';

export function preload(src) {
  if (!src) return Promise.resolve();
  const img = new Image();
  img.src = src;
  return img.decode().catch(() => {});
}

// Art the board hasn't shown yet but a scene is about to: only what's close,
// since each picture is around half a megabyte.
export function upcomingArt(state) {
  const art = [];
  for (const p of state.players) {
    const needed = parseIntField(chickenStage(p.chickenName, p.stage).mealsToNext, Infinity);
    if (p.alive && p.stage < 3 && needed - p.mealCounter <= 2) art.push(chickenImagePath(p.chickenName, p.stage + 1));
  }
  const hunters = state.predators.filter((p) => !p.isBoss && !p.defeated);
  if (state.day === 7) hunters.filter((p) => p.stage < 3).forEach((p) => art.push(predatorImagePath(p.name, p.stage + 1)));
  const boss = state.predators.find((p) => p.isBoss);
  if (boss && !boss.revealed && hunters.length === 1) art.push(predatorImagePath(boss.name, boss.stage));
  return art.filter(Boolean);
}
