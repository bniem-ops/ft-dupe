// Finds the big moments between two versions of the game: a level-up, a
// predator falling, the boss turning over, a new season, a mid-day change of
// weather, the end. Compares states rather than hooking into the actions, so
// a moment is found the same way whoever caused it and however (an attack, a
// card, a day ending). Pure data in, pure data out: no DOM and no rules.
//
// Each moment has an `id` that names the event itself. A save that fails and
// is then heard about anyway shows the same change twice; the caller uses
// the id to play it once.

const SEASONS = ['Spring', 'Summer', 'Fall'];
const dayNumber = (state) => SEASONS.indexOf(state.season) * 7 + state.day;
export const turnId = (state) => `${state.season}|${state.day}|${state.currentPlayerIndex}`;

// True when this device missed more than a day (asleep, or offline) and is
// catching up. Old news doesn't get a scene.
export function wasAway(before, after) {
  return dayNumber(after) - dayNumber(before) > 1;
}

// In the order they should play. Only ever looks forward: when a rejected
// action is rolled back, the board returning to how it was is not a moment.
export function findMoments(before, after) {
  const moments = [];
  const add = (kind, subject, details) => moments.push({ kind, id: `${kind}|${subject}`, state: after, ...details });

  for (const was of before.predators) {
    const now = after.predators.find((p) => p.name === was.name);
    if (!now?.defeated || was.defeated) continue;
    const holds = (state, id) => state.players.find((p) => p.id === id).lootDrops.includes(was.name);
    const killer = after.players.find((p) => holds(after, p.id) && !holds(before, p.id));
    add('defeat', was.name, { predatorName: was.name, stage: now.stage, killerId: killer?.id ?? null });
  }

  for (const was of before.players) {
    const now = after.players.find((p) => p.id === was.id);
    // A revived player may come back as a different bird; that isn't growing up.
    if (now.chickenName !== was.chickenName || now.stage <= was.stage) continue;
    add('levelUp', `${turnId(after)}|${was.id}|${now.stage}`, { playerId: was.id, was, now });
  }

  const bossWas = before.predators.find((p) => p.isBoss);
  const boss = after.predators.find((p) => p.isBoss);
  if (bossWas && !bossWas.revealed && boss.revealed && !boss.defeated) add('boss', boss.name, { boss });

  if (SEASONS.indexOf(after.season) > SEASONS.indexOf(before.season)) {
    const grown = after.predators
      .map((now, i) => ({ now, was: before.predators[i] }))
      .filter(({ now, was }) => !now.defeated && now.stage > was.stage);
    add('season', after.season, { from: before.season, grown });
  }

  // Cards drawn as a phase begins are flipped by hand in the day-end panel.
  // This is the other kind: an ability or a predator changing the weather
  // in the middle of a day.
  const sameDay = dayNumber(before) === dayNumber(after);
  const left = (state) => state.weather.seasonDecks[after.season].length;
  if (sameDay && left(after) < left(before) && after.weather.active) add('weather', `${after.season}|${left(after)}`, { midDay: true });

  // A game someone called off has no last stand to show.
  if (after.gameOver && !before.gameOver && !after.endedEarlyBy) add('ending', 'only', {});
  return moments;
}

export function endingText(state) {
  if (state.won) return 'All 4 Predators defeated before the 3rd season ended, with everyone alive.';
  if (state.players.every((p) => !p.alive)) return 'The whole flock has fallen.';
  return 'The 3rd season ended before every Predator was defeated (or a downed player never made it back for their first turn).';
}

// "Egg Stash - Place 3 eggs…" → its name and its text.
export function splitLoot(lootDrop) {
  const [name, ...rest] = (lootDrop ?? '').split(' - ');
  return { name: name.trim(), text: rest.join(' - ').trim() };
}

// How each Weather Card looks and sounds when it turns over.
const WEATHER_LOOKS = {
  Fair: { sky: 'sun', falls: 'petal', sound: 'chime' },
  Sunny: { sky: 'sun', falls: 'mote', sound: 'chime' },
  'Heat Wave': { sky: 'heat', falls: 'mote', sound: 'wind' },
  Drought: { sky: 'heat', falls: 'dust', sound: 'wind' },
  Freezing: { sky: 'ice', falls: 'snow', sound: 'wind' },
  Snow: { sky: 'ice', falls: 'snow', sound: 'chime' },
  Hail: { sky: 'storm', falls: 'hail', sound: 'rain' },
  'Ice Melts': { sky: 'ice', falls: 'drizzle', sound: 'rain' },
  Nighttime: { sky: 'night', falls: 'star', sound: 'night' },
  'Daylight Savings': { sky: 'night', falls: 'star', sound: 'night' },
  Pollen: { sky: 'pollen', falls: 'mote', sound: 'wind' },
  'Bird Flu': { sky: 'sick', falls: 'mote', sound: 'night' },
  'Lightning Storm': { sky: 'storm', falls: 'rain', sound: 'thunder', flash: true },
  'Flash Flood': { sky: 'storm', falls: 'rain', sound: 'rain' },
  'Pouring Rain': { sky: 'storm', falls: 'rain', sound: 'rain' },
  Tornado: { sky: 'storm', falls: 'leaf-gust', sound: 'wind', shake: true },
  'Severe Wind': { sky: 'fall', falls: 'leaf-gust', sound: 'wind' },
  'Dust Storm': { sky: 'heat', falls: 'dust', sound: 'wind' },
  Mudslide: { sky: 'mud', falls: 'rain', sound: 'thunder', shake: true },
  Earthquake: { sky: 'mud', falls: 'dust', sound: 'thunder', shake: true },
  Fog: { sky: 'fog', falls: 'fog', sound: 'wind' },
};

export function weatherLook(cardName) {
  return WEATHER_LOOKS[cardName] ?? { sky: 'sun', falls: 'mote', sound: 'chime' };
}
export const WEATHER_WITH_LOOKS = Object.keys(WEATHER_LOOKS);
