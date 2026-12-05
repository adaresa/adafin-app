import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import {
  addSystemVolumeListener,
  getSystemVolume,
  isSystemVolumeAvailable,
  isSystemVolumeFixed,
  type MpvPlayerViewRef,
} from "@/modules";

// iOS 18 can answer 0 to the first `outputVolume` read on an unmuted device.
const IOS_INITIAL_READ_RECHECK_MS = 1000;

/**
 * The device volume OR the player's own mute: neither is visible everywhere.
 * `toggleMute` drives the player only, so leaving muted cannot strand the
 * device at zero.
 */
export const useMuteState = ({
  playerRef,
}: {
  playerRef: MutableRefObject<MpvPlayerViewRef | null>;
}) => {
  const [systemMuted, setSystemMuted] = useState(false);
  const [playerMuted, setPlayerMutedState] = useState(false);
  const recheckTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Always observed: the session report sends it as `IsMuted`.
  useEffect(() => {
    // A fixed-volume device never reports a change.
    if (!isSystemVolumeAvailable() || isSystemVolumeFixed()) return;

    let cancelled = false;
    const apply = (volume: number) => {
      if (!cancelled) setSystemMuted(volume <= 0);
    };

    const initial = getSystemVolume();
    if (initial <= 0 && Platform.isTV && Platform.OS === "ios") {
      // Apple TV over HDMI sees a placeholder volume that can read zero:
      // trust a zero only after a real change.
      apply(1);
    } else if (initial <= 0 && Platform.OS === "ios") {
      recheckTimer.current = setTimeout(() => {
        apply(getSystemVolume());
      }, IOS_INITIAL_READ_RECHECK_MS);
    } else {
      apply(initial);
    }

    const subscription = addSystemVolumeListener(({ volume }) => {
      // A real event supersedes the pending re-check.
      if (recheckTimer.current) {
        clearTimeout(recheckTimer.current);
        recheckTimer.current = null;
      }
      apply(volume);
    });

    return () => {
      cancelled = true;
      if (recheckTimer.current) {
        clearTimeout(recheckTimer.current);
        recheckTimer.current = null;
      }
      subscription.remove();
    };
  }, []);

  const setPlayerMuted = useCallback(
    (muted: boolean) => {
      setPlayerMutedState(muted);
      // Can reject before the player is ready; the JS state stays authoritative.
      playerRef.current?.setMute?.(muted)?.catch((error) => {
        console.warn("[useMuteState] setMute failed:", error);
      });
    },
    [playerRef],
  );

  const toggleMute = useCallback(() => {
    setPlayerMuted(!playerMuted);
  }, [playerMuted, setPlayerMuted]);

  // A mute asked for before the first native handle reached nothing.
  const reapplyPlayerMute = useCallback(() => {
    if (!playerMuted) return;
    playerRef.current?.setMute?.(true)?.catch((error) => {
      console.warn("[useMuteState] setMute failed:", error);
    });
  }, [playerMuted, playerRef]);

  return {
    isMuted: systemMuted || playerMuted,
    playerMuted,
    toggleMute,
    setPlayerMuted,
    reapplyPlayerMute,
  };
};
