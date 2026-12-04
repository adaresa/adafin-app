// Tab screens stay mounted: unfocused, these hold the last value and drop
// updates; focused, they read the current one.
import { useIsFocused } from "expo-router";
import { type Atom, useStore } from "jotai";
import { useCallback, useRef, useSyncExternalStore } from "react";

/** `useSyncExternalStore` that ignores the store while the screen is away. */
export const useSnapshotWhileFocused = <T>(
  subscribe: (onChange: () => void) => () => void,
  getSnapshot: () => T,
): T => {
  const focused = useIsFocused();
  const held = useRef<{ value: T } | null>(null);
  const gatedSubscribe = useCallback(
    (onChange: () => void) => (focused ? subscribe(onChange) : () => {}),
    [focused, subscribe],
  );
  const gatedSnapshot = useCallback(
    () => (focused || !held.current ? getSnapshot() : held.current.value),
    [focused, getSnapshot],
  );
  const value = useSyncExternalStore(gatedSubscribe, gatedSnapshot);
  held.current = { value };
  return value;
};

export const useAtomValueWhileFocused = <T>(anAtom: Atom<T>): T => {
  const store = useStore();
  const subscribe = useCallback(
    (onChange: () => void) => store.sub(anAtom, onChange),
    [store, anAtom],
  );
  const getSnapshot = useCallback(() => store.get(anAtom), [store, anAtom]);
  return useSnapshotWhileFocused(subscribe, getSnapshot);
};
