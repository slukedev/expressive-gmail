import { useState } from 'react';

/** The value, or the last one that was set: a dialog keeps its text while it animates closed after its subject is cleared. */
export function useHeld<T>(value: T | null | undefined): T | null | undefined {
  const [held, setHeld] = useState(value);
  if (value != null && value !== held) setHeld(value);
  return value ?? held;
}
