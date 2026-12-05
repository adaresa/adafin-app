import { atom } from "jotai";
import { storage } from "../mmkv";

const STORAGE_KEY = "selectedTVServer";

export interface SelectedTVServerState {
  address: string;
  name?: string;
}

function loadSelectedTVServer(): SelectedTVServerState | null {
  const stored = storage.getString(STORAGE_KEY);
  if (stored) {
    try {
      return JSON.parse(stored) as SelectedTVServerState;
    } catch {
      return null;
    }
  }
  return null;
}

function saveSelectedTVServer(server: SelectedTVServerState | null): void {
  if (server) {
    storage.set(STORAGE_KEY, JSON.stringify(server));
  } else {
    storage.remove(STORAGE_KEY);
  }
}

const baseSelectedTVServerAtom = atom<SelectedTVServerState | null>(
  loadSelectedTVServer(),
);

export const selectedTVServerAtom = atom(
  (get) => get(baseSelectedTVServerAtom),
  (_get, set, newValue: SelectedTVServerState | null) => {
    saveSelectedTVServer(newValue);
    set(baseSelectedTVServerAtom, newValue);
  },
);
