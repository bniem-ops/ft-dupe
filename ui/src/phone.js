// What this device's window has room for.
import { useEffect, useState } from 'preact/hooks';

const phoneQuery = window.matchMedia('(max-width: 900px)');
const shortQuery = window.matchMedia('(max-height: 819px)');

// Which of the two layouts to use. The number matches the phone media
// queries in the stylesheets.
export const usePhone = () => useMatch(phoneQuery);

// A laptop-sized window, where the left column has to fold something away.
export const useShortWindow = () => useMatch(shortQuery);

function useMatch(query) {
  const [matches, setMatches] = useState(query.matches);
  useEffect(() => {
    const update = () => setMatches(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return matches;
}
