// The quick reactions players can send each other. Pure: no DOM, no Firestore.

export const REACTIONS = [
  { key: 'clap', icon: '👏', text: 'Nice!', sound: 'clap' },
  { key: 'laugh', icon: '😂', text: 'Ha!', sound: 'cluck' },
  { key: 'gasp', icon: '😱', text: 'Yikes!', sound: 'gasp' },
  { key: 'thanks', icon: '❤️', text: 'Thanks!', sound: 'peep' },
  { key: 'luck', icon: '🍀', text: 'Good luck!', sound: 'chime' },
  { key: 'hurry', icon: '⏰', text: 'Tick tock!', sound: 'tick' },
];

export const findReaction = (key) => REACTIONS.find((r) => r.key === key);

// The shared document holds each player's latest reaction: { p1: { key, id } }.
// Lists the ones that aren't in `seen` ({ p1: id }). Skips kinds this version
// doesn't know, in case someone else is on a newer one.
export function newReactions(seen, latest) {
  return Object.entries(latest)
    .filter(([playerId, r]) => r?.id && r.id !== seen[playerId] && findReaction(r.key))
    .map(([playerId, r]) => ({ playerId, key: r.key, id: r.id }));
}
