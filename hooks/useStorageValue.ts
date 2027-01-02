import { useEffect, useState, useCallback } from 'react';
import { getValue, onStorageChange, type StorageKey, type StorageSchema } from '@/core/storage';

/** Live value of one storage key. Updates when the background changes it. */
export function useStorageValue<K extends StorageKey>(
  key: K,
  initial: StorageSchema[K],
): [StorageSchema[K], (next: StorageSchema[K]) => void] {
  const [value, setValue] = useState<StorageSchema[K]>(initial);

  useEffect(() => {
    let alive = true;
    let updated = false;
    getValue(key)
      .then((v) => {
        if (alive && !updated) setValue(v ?? initial);
      })
      .catch(() => undefined);
    const off = onStorageChange(key, (v) => {
      updated = true;
      setValue((v ?? initial) as StorageSchema[K]);
    });
    return () => {
      alive = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return [value, useCallback((next: StorageSchema[K]) => setValue(next), [])];
}
