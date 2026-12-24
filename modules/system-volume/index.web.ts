import type { EventSubscription } from "expo-modules-core";

/** A page has no say over the computer's volume: the video's own stands in for it. */
const output = () => document.querySelector("video");

export const isSystemVolumeAvailable = (): boolean => false;

export const getSystemVolume = (): number => output()?.volume ?? 1;

export const getSystemVolumeAsync = async (): Promise<number> =>
  getSystemVolume();

export const isSystemVolumeFixed = (): boolean => true;

export const addSystemVolumeListener = (): EventSubscription => ({
  remove: () => {},
});

export const setSystemVolume = (volume: number): void => {
  const video = output();
  if (!video) return;
  video.volume = Math.min(1, Math.max(0, volume));
  video.muted = false;
};

export const canStepSystemVolume = (): boolean => false;

export const stepSystemVolume = (): void => {};

export const hideSystemVolumeIndicator = (): (() => void) => () => {};
