import { useAtomValue } from "jotai";
import type React from "react";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";
import { INACTIVITY_LAST_ACTIVITY_STORAGE_KEY as INACTIVITY_LAST_ACTIVITY_KEY } from "@/constants/Inactivity";
import { useJellyfin, userAtom } from "@/providers/JellyfinProvider";
import {
  InactivityTimeout,
  settingsAtom,
  useSettings,
} from "@/utils/atoms/settings";
import { storage } from "@/utils/mmkv";

interface InactivityContextValue {
  resetInactivityTimer: () => void;
  pauseInactivityTimer: () => void;
  resumeInactivityTimer: () => void;
}

const InactivityContext = createContext<InactivityContextValue | undefined>(
  undefined,
);

/**
 * TV only: signs out after the configured inactivity timeout. Focus changes reset the count,
 * video playback pauses it, and the last activity is persisted, so time spent backgrounded or
 * closed counts too. Only counts while a user is signed in.
 */
export const InactivityProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const { settings } = useSettings();
  const { logout } = useJellyfin();
  // Only a signed-in user can be signed out: on the login screen a sign-out would tear down
  // the server being signed in to.
  const userId = useAtomValue(userAtom)?.Id;
  // Until the local settings load, the timeout is unknown.
  const settingsLoaded = useAtomValue(settingsAtom) !== null;
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const appStateRef = useRef<string | null | undefined>(AppState.currentState);
  const isPausedRef = useRef(false);
  const countedUserRef = useRef(userId);
  // A session restored at launch keeps its record until the timeout is known, then is
  // measured from it once.
  const launchCheckRef = useRef(Boolean(userId));
  const wasEnabledRef = useRef(false);

  const timeoutMs = settings.inactivityTimeout ?? InactivityTimeout.Disabled;
  const isEnabled = Platform.isTV && timeoutMs > 0 && Boolean(userId);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const updateLastActivity = useCallback(() => {
    if (!isEnabled) return;
    storage.set(INACTIVITY_LAST_ACTIVITY_KEY, Date.now());
  }, [isEnabled]);

  const getLastActivity = useCallback((): number => {
    return storage.getNumber(INACTIVITY_LAST_ACTIVITY_KEY) ?? Date.now();
  }, []);

  const startTimer = useCallback(
    (remainingMs?: number) => {
      if (!isEnabled || isPausedRef.current) return;

      clearTimer();

      const delay = remainingMs ?? timeoutMs;
      timerRef.current = setTimeout(() => {
        logout();
        storage.remove(INACTIVITY_LAST_ACTIVITY_KEY);
      }, delay);
    },
    [isEnabled, timeoutMs, clearTimer, logout],
  );

  const resetInactivityTimer = useCallback(() => {
    // Before the launch check, a focus would hide how long the TV was left.
    if (!isEnabled || isPausedRef.current || launchCheckRef.current) return;

    updateLastActivity();
    startTimer();
  }, [isEnabled, updateLastActivity, startTimer]);

  const pauseInactivityTimer = useCallback(() => {
    // Held even while the timeout is off: one turned on during a video must not count it.
    isPausedRef.current = true;
    if (!isEnabled) return;

    clearTimer();
    updateLastActivity();
  }, [isEnabled, clearTimer, updateLastActivity]);

  const resumeInactivityTimer = useCallback(() => {
    isPausedRef.current = false;
    if (!isEnabled) return;

    updateLastActivity();
    startTimer();
  }, [isEnabled, updateLastActivity, startTimer]);

  useEffect(() => {
    if (!isEnabled) return;

    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      const wasBackground =
        appStateRef.current === "background" ||
        appStateRef.current === "inactive";
      const isNowActive = nextAppState === "active";

      if (wasBackground && isNowActive) {
        if (isPausedRef.current) {
          appStateRef.current = nextAppState;
          return;
        }

        const lastActivity = getLastActivity();
        const elapsed = Date.now() - lastActivity;

        if (elapsed >= timeoutMs) {
          logout();
          storage.remove(INACTIVITY_LAST_ACTIVITY_KEY);
        } else {
          const remainingMs = timeoutMs - elapsed;
          startTimer(remainingMs);
        }
      } else if (nextAppState === "background" || nextAppState === "inactive") {
        clearTimer();
      }

      appStateRef.current = nextAppState;
    };

    const subscription = AppState.addEventListener(
      "change",
      handleAppStateChange,
    );

    return () => {
      subscription.remove();
    };
  }, [isEnabled, timeoutMs, getLastActivity, startTimer, clearTimer, logout]);

  useEffect(() => {
    if (!Platform.isTV) return;

    if (!userId) {
      countedUserRef.current = undefined;
      launchCheckRef.current = false;
      wasEnabledRef.current = false;
      isPausedRef.current = false;
      clearTimer();
      storage.remove(INACTIVITY_LAST_ACTIVITY_KEY);
      return;
    }

    if (userId !== countedUserRef.current) {
      // A sign-in or user switch starts a new count, so a timeout set right after is measured
      // from here.
      countedUserRef.current = userId;
      launchCheckRef.current = false;
      isPausedRef.current = false;
      storage.set(INACTIVITY_LAST_ACTIVITY_KEY, Date.now());
    }

    if (!settingsLoaded) return;
    const enabled = timeoutMs > 0;
    const turnedOn = enabled && !wasEnabledRef.current;
    wasEnabledRef.current = enabled;
    const atLaunch = launchCheckRef.current;
    launchCheckRef.current = false;

    if (!enabled) {
      clearTimer();
      return;
    }
    if (isPausedRef.current) return;

    // Turned on mid-session or with no record: counted from now. At launch the record stands,
    // which is how a TV left alone while the app was closed is signed out when it opens.
    if (
      (turnedOn && !atLaunch) ||
      storage.getNumber(INACTIVITY_LAST_ACTIVITY_KEY) === undefined
    ) {
      storage.set(INACTIVITY_LAST_ACTIVITY_KEY, Date.now());
    }

    const elapsed = Date.now() - getLastActivity();
    if (elapsed >= timeoutMs) {
      logout();
      storage.remove(INACTIVITY_LAST_ACTIVITY_KEY);
      return;
    }
    startTimer(timeoutMs - elapsed);

    return () => {
      clearTimer();
    };
  }, [
    userId,
    settingsLoaded,
    timeoutMs,
    getLastActivity,
    startTimer,
    clearTimer,
    logout,
  ]);

  const contextValue = useMemo<InactivityContextValue>(
    () => ({
      resetInactivityTimer,
      pauseInactivityTimer,
      resumeInactivityTimer,
    }),
    [resetInactivityTimer, pauseInactivityTimer, resumeInactivityTimer],
  );

  return (
    <InactivityContext.Provider value={contextValue}>
      {children}
    </InactivityContext.Provider>
  );
};

/** No-op functions outside the provider. */
export const useInactivity = (): InactivityContextValue => {
  const context = useContext(InactivityContext);

  if (!context) {
    return {
      resetInactivityTimer: () => {},
      pauseInactivityTimer: () => {},
      resumeInactivityTimer: () => {},
    };
  }

  return context;
};
