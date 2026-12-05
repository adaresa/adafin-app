import { atom } from "jotai";
import type { SyncPlaySeed } from "@/features/syncplay/types";

// Null when the page has nothing a group can play; the sheet opens either way.
export const tvSyncPlayModalAtom = atom<SyncPlaySeed | null>(null);
