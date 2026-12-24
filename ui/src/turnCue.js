// Whose turn it is, in the words the table sees. Pure: no DOM.

export function currentPlayerId(state) {
  return state.turnOrder[state.currentPlayerIndex];
}

// Only worth announcing when there's someone else to wait for.
export function isMyTurn(state, myPlayerId) {
  if (state.gameOver || state.players.length < 2 || currentPlayerId(state) !== myPlayerId) return false;
  return state.players.find((p) => p.id === myPlayerId).alive;
}

export function turnLabel(state, myPlayerId, playerNames) {
  const id = currentPlayerId(state);
  if (id === myPlayerId) return 'Your turn';
  const name = playerNames?.[id] ?? id;
  return `${name}${/s$/i.test(name) ? '’' : '’s'} turn`;
}
