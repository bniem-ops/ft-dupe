// Which of the two layouts this device gets. The number matches the phone
// media queries in the stylesheets.
import { useEffect, useState } from 'preact/hooks';

const query = window.matchMedia('(max-width: 900px)');

export function usePhone() {
  const [phone, setPhone] = useState(query.matches);
  useEffect(() => {
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return phone;
}
