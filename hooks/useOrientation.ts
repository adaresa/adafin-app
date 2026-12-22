import * as Device from "expo-device";
import type { OrientationChangeEvent } from "expo-screen-orientation";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import { Dimensions, Platform } from "react-native";
import {
  ORIENTATION_COVER_DRAW_MS,
  TABLET_MIN_SHORT_SIDE,
} from "@/constants/Values";
import {
  addOrientationChangeListener,
  getOrientationAsync,
  lockAsync,
  Orientation as OrientationEnum,
  OrientationLock,
  unlockAsync,
} from "@/packages/expo-screen-orientation";
import { orientationCoverAtom } from "@/utils/atoms/orientationCover";
import { store } from "@/utils/store";
import { Orientation } from "../packages/expo-screen-orientation.tv";

/**
 * The window's orientation: the module reports nothing until it has seen one,
 * and a never-rotated simulator shows it none.
 */
const windowOrientationLock =
  (): (typeof OrientationLock)[keyof typeof OrientationLock] => {
    // biome-ignore lint/plugin/no-dimensions-window-in-ui: read once, for the first orientation; the module's events keep it current
    const { width, height } = Dimensions.get("window");
    return width > height
      ? OrientationLock.LANDSCAPE
      : OrientationLock.PORTRAIT_UP;
  };

const orientationToOrientationLock = (
  orientation: (typeof OrientationEnum)[keyof typeof OrientationEnum],
): (typeof OrientationLock)[keyof typeof OrientationLock] => {
  switch (orientation) {
    case Orientation.LANDSCAPE_LEFT:
      return OrientationLock.LANDSCAPE_LEFT;
    case Orientation.LANDSCAPE_RIGHT:
      return OrientationLock.LANDSCAPE_RIGHT;
    case Orientation.PORTRAIT_UP:
      return OrientationLock.PORTRAIT_UP;
    case Orientation.UNKNOWN:
      return windowOrientationLock();
    default:
      return OrientationLock.PORTRAIT_UP;
  }
};

// An iPad runs the iPhone app at a phone's size, so only its model tells.
const isTablet = (): boolean => {
  if (Device.modelId?.startsWith("iPad")) return true;
  const { width, height } = Dimensions.get("screen");
  return Math.min(width, height) >= TABLET_MIN_SHORT_SIDE;
};

/** Outside the video player: a phone stays upright, a tablet turns. */
const applyAppOrientation = async () => {
  if (Platform.isTV) return;
  if (isTablet()) await unlockAsync();
  else await lockAsync(OrientationLock.PORTRAIT_UP);
};

/** Hides a sideways page from the moment its video closes until it is upright. */
const coverUntilUpright = () => {
  if (Platform.isTV || isTablet()) return;
  // biome-ignore lint/plugin/no-dimensions-window-in-ui: read as the video closes
  const page = Dimensions.get("window");
  // Half of an upright split screen is wide too, and never turns.
  const screen = Platform.OS === "android" ? Dimensions.get("screen") : page;
  if (page.width > page.height && screen.width > screen.height) {
    store.set(orientationCoverAtom, true);
  }
};

/** Locks taken by players, to tell whether one came during a wait. */
let playerLocks = 0;

/** Back from the player, once a cover over the page has been drawn. */
const restoreAppOrientation = async () => {
  if (store.get(orientationCoverAtom)) {
    const locksBefore = playerLocks;
    await new Promise((resolve) =>
      setTimeout(resolve, ORIENTATION_COVER_DRAW_MS),
    );
    // The next video opened meanwhile, and holds its own lock.
    if (playerLocks !== locksBefore) return;
  }
  await applyAppOrientation();
};

/** For the root layout: holds the app's orientation from the first render. */
export const useAppOrientation = () => {
  // A layout effect, so a player opened by the launch link locks after it, not before.
  useLayoutEffect(() => {
    void applyAppOrientation();
  }, []);
};

export const useOrientation = () => {
  // The module answers a render after mount: start from the window.
  const [orientation, setOrientation] = useState(() =>
    Platform.isTV ? OrientationLock.LANDSCAPE : windowOrientationLock(),
  );

  useEffect(() => {
    if (Platform.isTV) return;

    const orientationSubscription = addOrientationChangeListener(
      (event: OrientationChangeEvent) => {
        setOrientation(
          orientationToOrientationLock(event.orientationInfo.orientation),
        );
      },
    );

    getOrientationAsync().then(
      (orientation: (typeof OrientationEnum)[keyof typeof OrientationEnum]) => {
        setOrientation(orientationToOrientationLock(orientation));
      },
    );

    return () => {
      orientationSubscription.remove();
    };
  }, []);

  const lockOrientation = useCallback(
    async (lock: (typeof OrientationLock)[keyof typeof OrientationLock]) => {
      if (Platform.isTV) return;

      playerLocks += 1;
      // The next video has opened: it must not start under the last one's cover.
      store.set(orientationCoverAtom, false);
      if (lock === OrientationLock.DEFAULT) {
        await unlockAsync();
      } else {
        await lockAsync(lock);
      }
    },
    [],
  );

  /** Back from the player to the app's own orientation. */
  const restoreOrientation = useCallback(restoreAppOrientation, []);

  return {
    orientation,
    setOrientation,
    lockOrientation,
    restoreOrientation,
    coverUntilUpright,
  };
};
