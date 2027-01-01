// Puts the engine's reasons for refusing something ("p1 does not have 2 food
// to Eat") into words for the player who tried it. Pure: no DOM.
const THINGS = { egg: 'eggs', eggs: 'eggs', 'egg(s)': 'eggs', food: 'food' };
// A player's id, as it appears in the engine's messages.
const WHO = '(p\\d+)';
const rule = (pattern, say) => [new RegExp(pattern.replace(/WHO/g, WHO)), say];

// Tried in order. `who(id)` gives a name, or null for the reader themselves.
const RULES = [
  rule("^It is not WHO's turn", (m, who) => (who(m[1]) ? `It isn’t ${who(m[1])}’s turn.` : 'It isn’t your turn.')),
  rule('^WHO is not alive', (m, who) => (who(m[1]) ? `${who(m[1])} is out for now.` : 'You’re out for now, so you can’t do that.')),
  rule('^WHO has no actions remaining', () => 'You have no actions left this turn.'),
  rule('^WHO needs (\\d+) action\\(s\\) to Forage', (m) => `Foraging takes ${m[2]} actions right now.`),
  rule('^WHO has already used their free ability', () => 'You’ve already used your free move this turn.'),
  rule('^WHO cannot (Heal|Eat) until', (m) => `You can’t ${m[2].toLowerCase()} until the next Egg Exchange.`),
  rule('^WHO cannot leave (.+) until', (m) => `You can’t leave ${m[2]} until the next Egg Exchange.`),
  rule('^(.+) cannot be entered right now \\((.+)\\)', (m) => `You can’t go into ${m[1]} while ${m[2]} lasts.`),
  rule('^Cannot leave the Coop right now \\((.+)\\)', (m) => `You can’t leave the Coop while ${m[1]} lasts.`),
  rule('^Cannot Fight Grubs right now \\((.+)\\)', (m) => `No fighting Grubs while ${m[1]} lasts.`),
  rule('^(Lay Egg|Heal|Brood) requires being Inside', (m) => `You can only ${m[1] === 'Lay Egg' ? 'lay an egg' : m[1].toLowerCase()} in the Coop.`),
  rule('^(Eat|Forage) requires being Outside', (m) => `You can only ${m[1].toLowerCase()} outside the Coop.`),
  rule('^Chicks cannot Lay Egg', () => 'Chicks can’t lay eggs yet.'),
  rule('^WHO does not have (an egg|(\\d+) (food|eggs?|egg\\(s\\)))', (m, who) => {
    const things = m[4] ? THINGS[m[4]] : 'eggs';
    const need = m[3] ? ` It takes ${m[3]}.` : ' It takes 1.';
    return `${who(m[1]) ? `${who(m[1])} doesn’t` : 'You don’t'} have enough ${things} for that.${need}`;
  }),
  rule('^WHO has no egg', () => 'You don’t have enough eggs for that. It takes 1.'),
  rule('^(.+) cannot be attacked today', (m) => `${m[1]} can’t be attacked on the day someone moves in.`),
  rule('^WHO must be nearby the (inside|outside) Grub', (m) =>
    m[2] === 'inside' ? 'That Grub is in the Coop. Go there to fight it.' : 'That Grub is outside. Leave the Coop to fight it.',
  ),
  rule('^WHO must be nearby the (inside|outside) discard', () => 'You need to be on the same side as that pile.'),
  rule('^WHO must be nearby WHO', (m, who) => `${who(m[1]) ?? who(m[2]) ?? 'That player'} isn’t where you are.`),
  rule('^WHO must be nearby to', (m, who) => `${who(m[1]) ?? 'That player'} isn’t where you are.`),
  rule('^WHO must be nearby (.+) to', (m) => `${m[2]} isn’t where you are.`),
  rule('^(.+) must be nearby to', (m) => `${m[1]} isn’t where you are.`),
  rule("attack strength cannot exceed (\\d+)", (m) => `You can’t hit harder than ${m[1]} right now.`),
  rule('^No face-up Grub', () => 'There’s no Grub there right now.'),
  rule('is not over their Bonus Card hand limit', () => 'You can only discard when you hold too many cards.'),
  rule('no Extra Action Token available', () => 'You’ve used your extra action for this season.'),
  rule('Extra Action Token is already available', () => 'Your extra action is already ready.'),
  rule('has already had its Reward used|has already been used', () => 'You’ve already used that.'),
  rule("already used this phase's weather", () => 'You’ve already used this weather’s action.'),
  rule('is immune to the active weather', () => 'This weather doesn’t affect you.'),
  rule("^WHO hasn't left WHO's location", (m, who) => `${who(m[1]) ?? 'That player'} hasn’t gone anywhere yet.`),
  rule('requires a teammate', () => 'Pick a teammate for this card first.'),
  rule('requires an enemy target', () => 'Pick a Predator or Grub for this card first.'),
  rule('requires a target for the die roll', () => 'Pick whose roll this is for first.'),
  rule('^WHO is picking a roll', (m, who) => `${who(m[1]) ? `${who(m[1])} is` : 'You’re'} still picking a roll for Fox’s Staff.`),
  rule('^(There is no roll to pick|Only WHO can pick)', () => 'That roll has already been settled.'),
  rule('^The game has already ended', () => 'This game is already over.'),
];

export function plainProblem(message, playerNames, myPlayerId) {
  const nameOf = (id) => playerNames?.[id] ?? id;
  const who = (id) => (id === myPlayerId ? null : nameOf(id));
  for (const [pattern, say] of RULES) {
    const match = message.match(pattern);
    const said = match && say(match, who);
    if (said) return said;
  }
  // Never a bare "p1", whatever it says.
  const named = message.replace(/\bp\d+\b/g, nameOf);
  return /[.!?]$/.test(named) ? named : `${named}.`;
}
