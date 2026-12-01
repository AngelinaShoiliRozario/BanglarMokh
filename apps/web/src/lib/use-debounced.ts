import { useEffect, useState } from 'react';

/** Returns `value` only after it has stopped changing for `delay` ms. Used for search boxes so we do not call the server on every key. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
