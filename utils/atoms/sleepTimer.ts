import { atom } from "jotai";

const MS_PER_MINUTE = 60_000;

export interface SleepTimer {
  minutes: number;
  endsAt: number;
}

/** In memory, and outside the player: a new quality or track replaces the player's screen. */
export const sleepTimerAtom = atom<SleepTimer | null>(null);

export const startSleepTimer = (
  minutes: number,
  nowMs: number = Date.now(),
): SleepTimer => ({ minutes, endsAt: nowMs + minutes * MS_PER_MINUTE });

export const isSleepTimerDue = (
  timer: SleepTimer | null,
  nowMs: number = Date.now(),
): boolean => timer !== null && nowMs >= timer.endsAt;

export const sleepTimerMinutesLeft = (
  timer: SleepTimer,
  nowMs: number = Date.now(),
): number => Math.max(1, Math.ceil((timer.endsAt - nowMs) / MS_PER_MINUTE));
