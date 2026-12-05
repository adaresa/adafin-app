import type { EventSubscription } from "expo-modules-core";
import { Platform, requireNativeModule } from "expo-modules-core";

export type SystemVolumeChangeEvent = {
  /** 0..1. */
  volume: number;
};

type SystemVolumeNativeModule = {
  getVolume(): number;
  getVolumeAsync(): Promise<number>;
  isVolumeFixed(): boolean;
  setVolume(volume: number): Promise<void> | void;
  setVolumeIndicatorHidden(hidden: boolean): Promise<void>;
  addListener(
    event: "onVolumeChange",
    listener: (event: SystemVolumeChangeEvent) => void,
  ): EventSubscription;
};

// An unlinked module degrades to unsupported instead of crashing the bundle.
const SystemVolumeModule: SystemVolumeNativeModule | null = (() => {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  try {
    return requireNativeModule<SystemVolumeNativeModule>("SystemVolume");
  } catch {
    return null;
  }
})();

export const isSystemVolumeAvailable = (): boolean =>
  SystemVolumeModule !== null;

/** 1 when unsupported, so a missing module never reads as muted. */
export const getSystemVolume = (): number => {
  if (!SystemVolumeModule) return 1;
  try {
    return SystemVolumeModule.getVolume();
  } catch (error) {
    console.warn("[SystemVolume] getVolume failed:", error);
    return 1;
  }
};

/** Off the JS thread: on iOS the read is an audio server round trip that can take seconds. */
export const getSystemVolumeAsync = async (): Promise<number> => {
  if (!SystemVolumeModule) return 1;
  try {
    return await SystemVolumeModule.getVolumeAsync();
  } catch (error) {
    console.warn("[SystemVolume] getVolumeAsync failed:", error);
    return 1;
  }
};

/**
 * True where the app cannot follow the output volume (a TV box on an AV
 * receiver); never on Apple platforms. Callers fall back to the player mute.
 */
export const isSystemVolumeFixed = (): boolean => {
  if (!SystemVolumeModule) return true;
  try {
    return SystemVolumeModule.isVolumeFixed();
  } catch (error) {
    console.warn("[SystemVolume] isVolumeFixed failed:", error);
    return true;
  }
};

export const addSystemVolumeListener = (
  listener: (event: SystemVolumeChangeEvent) => void,
): EventSubscription => {
  if (!SystemVolumeModule) return { remove: () => {} } as EventSubscription;
  return SystemVolumeModule.addListener("onVolumeChange", listener);
};

/** iOS shows the system indicator unless held back; tvOS does nothing (the TV owns the volume). */
export const setSystemVolume = (volume: number): void => {
  if (!SystemVolumeModule) return;
  try {
    const pending = SystemVolumeModule.setVolume(
      Math.min(1, Math.max(0, volume)),
    );
    pending?.catch((error) =>
      console.warn("[SystemVolume] setVolume failed:", error),
    );
  } catch (error) {
    console.warn("[SystemVolume] setVolume failed:", error);
  }
};

let indicatorHolds = 0;

const applyIndicatorHidden = (hidden: boolean) =>
  SystemVolumeModule?.setVolumeIndicatorHidden(hidden).catch((error) =>
    console.warn("[SystemVolume] setVolumeIndicatorHidden failed:", error),
  );

/**
 * Hides the system volume indicator until the returned function is called.
 * Holds nest, so a gesture ending does not bring it back over a slider still shown.
 */
export const hideSystemVolumeIndicator = (): (() => void) => {
  if (!SystemVolumeModule) return () => {};
  indicatorHolds += 1;
  if (indicatorHolds === 1) applyIndicatorHidden(true);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    indicatorHolds -= 1;
    if (indicatorHolds === 0) applyIndicatorHidden(false);
  };
};
