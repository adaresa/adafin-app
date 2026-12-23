import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform } from "react-native";
import useRouter from "@/hooks/useAppRouter";
import { useWebSocketContext } from "@/providers/WebSocketProvider";

interface UseWebSocketProps {
  /** Now, not as last drawn: two commands can come before the next render. */
  isPlayingRef: { readonly current: boolean };
  togglePlay: () => void;
  /** Ends the playback and leaves the player. */
  stopPlayback: () => void;
  offline: boolean;

  nextTrack: () => void;
  previousTrack: () => void;
  rewindPlayback: () => void;
  fastForwardPlayback: () => void;
  seekPlayback: (positionTicks: number) => void;
  volumeUp: () => void;
  volumeDown: () => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  setAudioStreamIndex: (index: number) => void;
  /** -1 turns them off. */
  setSubtitleStreamIndex: (index: number) => void;
}

/** Playstate carries its payload flat, a GeneralCommand under `Arguments`, as strings. */
interface CommandData {
  Command?: string;
  Name?: string;
  SeekPositionTicks?: number | string | null;
  Arguments?: Record<string, string> | null;
}

const withNumber = (value: unknown, run: (number: number) => void) => {
  const number = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isNaN(number)) run(number);
};

/** What another client asks of the JS player, through the server. */
export const useWebSocket = (props: UseWebSocketProps) => {
  const router = useRouter();
  const { subscribe } = useWebSocketContext();
  const { t } = useTranslation();

  const handle = (data: CommandData | null | undefined) => {
    if (props.offline) return;
    const args = data?.Arguments;
    switch (data?.Command || data?.Name) {
      case "PlayPause":
        return props.togglePlay();
      case "Stop":
        return props.stopPlayback();
      case "Pause":
        if (props.isPlayingRef.current) props.togglePlay();
        return;
      case "Unpause":
        if (!props.isPlayingRef.current) props.togglePlay();
        return;
      case "NextTrack":
        return props.nextTrack();
      case "PreviousTrack":
        return props.previousTrack();
      case "Rewind":
        return props.rewindPlayback();
      case "FastForward":
        return props.fastForwardPlayback();
      case "Seek":
        return withNumber(
          args?.SeekPositionTicks ?? data?.SeekPositionTicks,
          props.seekPlayback,
        );
      case "SetAudioStreamIndex":
        return withNumber(args?.Index, props.setAudioStreamIndex);
      case "SetSubtitleStreamIndex":
        return withNumber(args?.Index, props.setSubtitleStreamIndex);
      case "VolumeUp":
        return props.volumeUp();
      case "VolumeDown":
        return props.volumeDown();
      case "SetVolume":
        return withNumber(args?.Volume, props.setVolume);
      case "ToggleMute":
        return props.toggleMute();
      case "Back":
        if (router.canGoBack()) router.back();
        return;
      case "GoHome":
        return router.push("/");
      case "GoToSettings":
        // TV keeps Settings as a tab of its own (utils/tvTabs.ts).
        return router.push(
          Platform.isTV ? "/(auth)/(tabs)/(tv-settings)" : "/settings",
        );
      case "DisplayMessage":
        return Alert.alert(
          t("player.message_from_server", { message: args?.Header }),
          args?.Text,
        );
    }
  };
  const handleRef = useRef(handle);
  useEffect(() => {
    handleRef.current = handle;
  });

  // Not SyncPlay's messages: its coordinator schedules them, and handled here
  // they would echo pause and seek back into the group.
  useEffect(() => {
    const run = (data: CommandData) => handleRef.current(data);
    const unsubscribes = [
      subscribe("GeneralCommand", run),
      subscribe("Playstate", run),
    ];
    return () => {
      for (const unsubscribe of unsubscribes) unsubscribe();
    };
  }, [subscribe]);
};
