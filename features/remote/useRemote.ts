import {
  GeneralCommandType,
  PlaystateCommand,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useAtomValue, useStore } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { apiAtom } from "@/utils/atoms/api";
import { writeErrorLog } from "@/utils/log";
import { msToTicks } from "@/utils/time";
import {
  pendingPressesAtom,
  remoteSnapshotAtom,
  stoppedSessionAtom,
} from "./remoteAtoms";
import {
  type PendingPresses,
  type RemoteAbilities,
  type RemotePlayback,
  type RemoteSession,
  remoteAbilities,
  remotePlayback,
} from "./remoteState";

/** Quick presses of a skip button are one seek: each makes the player buffer. */
const SEEK_SETTLE_MS = 300;

export interface Remote {
  session: RemoteSession;
  device: string;
  playback: RemotePlayback;
  /** Between two videos. */
  busy: boolean;
  can: RemoteAbilities;
  playPause: () => void;
  seekTo: (positionTicks: number) => void;
  skip: (seconds: number) => void;
  next: () => void;
  previous: () => void;
  setAudio: (index: number) => void;
  setSubtitle: (index: number) => void;
  /** One step, as from the TV's own remote. False when it didn't get there. */
  stepVolume: (direction: 1 | -1) => Promise<boolean>;
  stop: () => void;
}

/** The other device's playback and its controls, or null when nothing plays. Renders every second. */
export const useRemote = (): Remote | null => {
  const { t } = useTranslation();
  const store = useStore();
  const api = useAtomValue(apiAtom);
  const snapshot = useAtomValue(remoteSnapshotAtom);
  const pending = useAtomValue(pendingPressesAtom);
  const [, tick] = useState(0);
  // A paused video stands still, but a press nobody confirms is taken back.
  const moving =
    snapshot !== null &&
    (!remotePlayback(snapshot, pending, Date.now()).paused ||
      Object.values(pending).some(Boolean));
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(() => tick((count) => count + 1), 1000);
    return () => clearInterval(timer);
  }, [moving]);

  const seekTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const send = useCallback(
    async (run: (sessionId: string) => Promise<unknown>) => {
      const sessionId = store.get(remoteSnapshotAtom)?.session.Id;
      if (!sessionId) return true;
      try {
        await run(sessionId);
        return true;
      } catch (error) {
        writeErrorLog("A remote command failed", error);
        store.set(pendingPressesAtom, {});
        toast.error(t("remote.failed"));
        return false;
      }
    },
    [store, t],
  );

  const actions = useMemo(() => {
    const now = () => {
      const current = store.get(remoteSnapshotAtom);
      return (
        current &&
        remotePlayback(current, store.get(pendingPressesAtom), Date.now())
      );
    };
    const press = (presses: PendingPresses) =>
      store.set(pendingPressesAtom, (before) => ({ ...before, ...presses }));
    const playstate = (command: PlaystateCommand, seekPositionTicks?: number) =>
      send(async (sessionId) => {
        if (!api) return;
        await getSessionApi(api).sendPlaystateCommand({
          sessionId,
          command,
          seekPositionTicks,
        });
      });
    const pickTrack = (name: GeneralCommandType, index: number) =>
      send(async (sessionId) => {
        if (!api) return;
        await getSessionApi(api).sendFullGeneralCommand({
          sessionId,
          generalCommand: { Name: name, Arguments: { Index: String(index) } },
        });
      });
    const seekTo = (positionTicks: number) => {
      const playback = now();
      const pressedOn = store.get(remoteSnapshotAtom)?.session;
      if (!playback || !pressedOn) return;
      const end = playback.durationTicks || Number.POSITIVE_INFINITY;
      const value = Math.round(Math.min(Math.max(0, positionTicks), end));
      press({ positionTicks: { value, at: Date.now() } });
      clearTimeout(seekTimer.current);
      seekTimer.current = setTimeout(() => {
        // Meant for that video on that device, whatever is shown by now.
        const shown = store.get(remoteSnapshotAtom)?.session;
        if (
          shown?.Id === pressedOn.Id &&
          shown.NowPlayingItem.Id === pressedOn.NowPlayingItem.Id
        )
          void playstate(PlaystateCommand.Seek, value);
      }, SEEK_SETTLE_MS);
    };
    const changeItem = (command: PlaystateCommand) => {
      // A seek still waiting was meant for the video that goes.
      clearTimeout(seekTimer.current);
      void playstate(command);
    };
    return {
      playPause: () => {
        const playback = now();
        if (!playback) return;
        const at = Date.now();
        press({
          paused: { value: !playback.paused, at },
          positionTicks: { value: playback.positionTicks, at },
        });
        // Not PlayPause: pressed twice in a hurry, it must end where it shows.
        void playstate(
          playback.paused ? PlaystateCommand.Unpause : PlaystateCommand.Pause,
        );
      },
      seekTo,
      skip: (seconds: number) => {
        const playback = now();
        if (playback)
          seekTo(playback.positionTicks + msToTicks(seconds * 1000));
      },
      next: () => changeItem(PlaystateCommand.NextTrack),
      previous: () => changeItem(PlaystateCommand.PreviousTrack),
      setAudio: (index: number) => {
        press({ audioIndex: { value: index, at: Date.now() } });
        void pickTrack(GeneralCommandType.SetAudioStreamIndex, index);
      },
      setSubtitle: (index: number) => {
        press({ subtitleIndex: { value: index, at: Date.now() } });
        void pickTrack(GeneralCommandType.SetSubtitleStreamIndex, index);
      },
      stepVolume: (direction: 1 | -1) =>
        send(async (sessionId) => {
          if (!api) return;
          await getSessionApi(api).sendFullGeneralCommand({
            sessionId,
            generalCommand: {
              Name:
                direction > 0
                  ? GeneralCommandType.VolumeUp
                  : GeneralCommandType.VolumeDown,
            },
          });
        }),
      stop: () => {
        const snapshot = store.get(remoteSnapshotAtom);
        if (!snapshot) return;
        void playstate(PlaystateCommand.Stop).then((sent) => {
          if (sent) return;
          // It plays on. A paused one would not report itself again.
          store.set(stoppedSessionAtom, null);
          store.set(remoteSnapshotAtom, (shown) => shown ?? snapshot);
        });
        store.set(stoppedSessionAtom, {
          id: snapshot.session.Id,
          at: Date.now(),
        });
        store.set(remoteSnapshotAtom, null);
        store.set(pendingPressesAtom, {});
      },
    };
  }, [api, send, store]);

  if (!snapshot) return null;
  const { session } = snapshot;
  return {
    session,
    device: session.DeviceName || session.Client || "",
    playback: remotePlayback(snapshot, pending, Date.now()),
    busy: snapshot.between === true,
    can: remoteAbilities(session),
    ...actions,
  };
};
