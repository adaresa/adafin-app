import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useNetInfo } from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import type React from "react";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Platform } from "react-native";
import { SystemBars } from "react-native-edge-to-edge";
import { buildNextEpisodePayload } from "@/features/player/native/auxData";
import { subscribeNativePlayerEvents } from "@/features/player/native/events";
import { sessionAsLeft } from "@/features/player/native/leftVideo";
import {
  presentFromRequest,
  replaceStream,
} from "@/features/player/native/lifecycle";
import {
  handleRemoteCommand,
  handleRemotePlay,
} from "@/features/player/native/remoteControl";
import type {
  NativePlayerCore,
  NativePlayerEnv,
} from "@/features/player/native/session";
import { useNativeSyncPlay } from "@/features/player/native/useNativeSyncPlay";
import { openDirectPlayer } from "@/features/player/openDirectPlayer";
import { parseRemotePlayCommand } from "@/features/player/parseRemotePlayCommand";
import { NativePlaybackReportQueue } from "@/features/player/playbackReportQueue";
import type { PlayRequest } from "@/features/player/playRequest";
import { NativeSyncPlayBufferingReporter } from "@/features/player/syncPlayBuffering";
import { enterLocalPlayback } from "@/features/remote/localPlayback";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useOrientation } from "@/hooks/useOrientation";
import { usePlaybackManager } from "@/hooks/usePlaybackManager";
import { useRemoteSubtitles } from "@/hooks/useRemoteSubtitles";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { useServerVersion } from "@/hooks/useServerVersion";
import {
  dismissNativePlayer,
  isNativePlayerModuleAvailable,
  updateNativePlayerNextEpisode,
} from "@/modules/mpv-player";
import { useDownload } from "@/providers/DownloadProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useWebSocketContext } from "@/providers/WebSocketProvider";
import {
  isNativePlayerSupported,
  isNativePlayerSupportedAndroidTV,
  isNativePlayerSupportedTV,
  useSettings,
} from "@/utils/atoms/settings";
import { resetStillWatchingSession } from "@/utils/stillWatching";
import { useVideoSession } from "@/utils/videoSession";

/** The JS side of the native player: wires its layers in `features/player/native/`. */

interface NativePlayerContextValue {
  presentFromRequest: (
    req: PlayRequest,
    options?: { isCurrent?: () => boolean },
  ) => Promise<boolean>;
  isActive: boolean;
}

const NativePlayerContext = createContext<NativePlayerContextValue>({
  presentFromRequest: async () => false,
  isActive: false,
});

export const useNativePlayer = (): NativePlayerContextValue =>
  useContext(NativePlayerContext);

export const NativePlayerProvider: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  // Apple TV mounts it too: each play decides by isNativeChromeActive.
  const enabled =
    (isNativePlayerSupported ||
      isNativePlayerSupportedTV ||
      isNativePlayerSupportedAndroidTV) &&
    isNativePlayerModuleAvailable();
  if (!enabled) {
    return <PlayCommandRouteFallback>{children}</PlayCommandRouteFallback>;
  }
  return <NativePlayerProviderInner>{children}</NativePlayerProviderInner>;
};

/** Without the native player, a server "Play" opens the JS route. */
const PlayCommandRouteFallback: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const { subscribe } = useWebSocketContext();
  const { enabled: inGroup, playItems } = useSyncPlay();
  useEffect(
    () =>
      subscribe("Play", (data: unknown) => {
        const req = parseRemotePlayCommand(data);
        if (!req) return;
        if (inGroup && !req.offline) {
          void playItems([req.itemId], 0, req.playbackPositionTicks || 0).catch(
            () => {},
          );
          return;
        }
        resetStillWatchingSession();
        openDirectPlayer(req);
      }),
    [subscribe, inGroup, playItems],
  );
  return <>{children}</>;
};

type CoreSeed = Pick<
  NativePlayerCore,
  | "env"
  | "apiRef"
  | "userRef"
  | "settingsRef"
  | "pluginSettingsRef"
  | "isConnectedRef"
  | "serverVersionRef"
  | "remoteSubtitlesRef"
>;

/**
 * Seeded with the first render's values: children's mount effects run before the provider's,
 * and one may already play (SyncPlayPlaybackBridge).
 */
const useNativePlayerCore = (seed: CoreSeed): NativePlayerCore => {
  const [core] = useState(() => {
    const ref = <T,>(current: T) => ({ current });
    const value: NativePlayerCore = {
      ...seed,
      replaceStream: (session, overrides) =>
        replaceStream(value, session, overrides),
      sessionRef: ref(null),
      syncRef: ref(
        undefined as unknown as NativePlayerCore["syncRef"]["current"],
      ),
      nativeSyncStateRef: ref(
        undefined as unknown as NativePlayerCore["nativeSyncStateRef"]["current"],
      ),
      saveLocalProgressRef: ref(() => {}),
      reportRemoteProgressRef: ref(async () => {}),
      nextItemRef: ref(null),
      previousItemRef: ref(null),
      reportQueue: new NativePlaybackReportQueue(),
      syncBufferingReporter: new NativeSyncPlayBufferingReporter(
        (buffering) => {
          const sync = value.syncRef.current;
          if (sync.enabled) sync.notifyBuffering(buffering);
        },
      ),
      playRequestTokenRef: ref(0),
      nativePipRef: ref(false),
      landscapeOnlyRef: ref(false),
      aliveRef: ref(true),
      lastDismissalRef: ref(null),
      countdownAdvanced: new WeakSet(),
      warmedSubtitleItemIds: new Set(),
    };
    return value;
  });
  useEffect(() => {
    core.aliveRef.current = true;
    return () => {
      core.aliveRef.current = false;
    };
  }, [core]);
  return core;
};

const NativePlayerProviderInner: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => {
  const api = useAtomValue(apiAtom);
  const queryClient = useQueryClient();
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const { isConnected } = useNetworkStatus();
  const network = useNetInfo();
  const { lockOrientation, restoreOrientation, coverUntilUpright } =
    useOrientation();
  const downloads = useDownload();
  const revalidateProgressCache = useInvalidatePlaybackProgressCache();
  const { subscribe } = useWebSocketContext();
  const [activeItem, setActiveItem] = useState<BaseItemDto | null>(null);
  const [isActive, setIsActive] = useState(false);
  // Whatever is cached will do: a server does not go back a major version.
  const serverVersion = useServerVersion({
    staleTime: Number.POSITIVE_INFINITY,
  });
  // The native search sheet's backend, as on the TV subtitle modal.
  const remoteSubtitles = useRemoteSubtitles({
    itemId: activeItem?.Id ?? "",
    item: activeItem ?? ({} as BaseItemDto),
  });
  const env: NativePlayerEnv = {
    t,
    queryClient,
    downloads,
    updateSettings,
    lockOrientation,
    restoreOrientation,
    coverUntilUpright,
    revalidateProgressCache,
    setActiveItem,
    setIsActive,
  };
  const core = useNativePlayerCore({
    env: { current: env },
    apiRef: { current: api },
    userRef: { current: user },
    settingsRef: { current: settings },
    pluginSettingsRef: { current: pluginSettings },
    isConnectedRef: { current: isConnected },
    serverVersionRef: { current: serverVersion },
    remoteSubtitlesRef: { current: remoteSubtitles },
  });
  useNativeSyncPlay(core, isActive, t);
  const playbackManager = usePlaybackManager({
    item: activeItem,
    isOffline: core.sessionRef.current?.offline ?? false,
    // Never on cellular: a download is what was chosen to play there.
    streamsAfterDownloads:
      network.isConnected === true &&
      network.type !== "cellular" &&
      network.type !== "unknown" &&
      !(network.details as { isConnectionExpensive?: boolean } | null)
        ?.isConnectionExpensive,
  });

  useEffect(() => {
    core.apiRef.current = api;
    core.userRef.current = user;
    core.settingsRef.current = settings;
    core.pluginSettingsRef.current = pluginSettings;
    core.isConnectedRef.current = isConnected;
    core.serverVersionRef.current = serverVersion;
    core.remoteSubtitlesRef.current = remoteSubtitles;
    core.saveLocalProgressRef.current =
      playbackManager.saveLocalPlaybackProgress;
    core.reportRemoteProgressRef.current =
      playbackManager.reportRemotePlaybackProgress;
    core.nextItemRef.current = playbackManager.nextItem;
    core.previousItemRef.current = playbackManager.previousItem;
    core.env.current = env;
  });

  useEffect(() => subscribeNativePlayerEvents(core), [core]);

  useEffect(() => {
    const session = core.sessionRef.current;
    if (!isActive || !session) return;
    const next = playbackManager.nextItem;
    void updateNativePlayerNextEpisode(
      !core.syncRef.current.enabled && next?.Id
        ? buildNextEpisodePayload(core, session, next)
        : null,
    );
  }, [playbackManager.nextItem, isActive, core.syncRef.current.enabled]);

  useEffect(
    () =>
      subscribe("Play", (data: unknown) => {
        const req = parseRemotePlayCommand(data);
        if (req) handleRemotePlay(core, req);
      }),
    [subscribe],
  );

  useEffect(() => {
    const unsubscribeGeneral = subscribe("GeneralCommand", (data: any) =>
      handleRemoteCommand(core, data?.Name, data?.Arguments),
    );
    // Playstate carries its payload flat.
    const unsubscribePlaystate = subscribe("Playstate", (data: any) =>
      handleRemoteCommand(core, data?.Command, data),
    );
    return () => {
      unsubscribeGeneral();
      unsubscribePlaystate();
    };
  }, [subscribe]);

  useEffect(() => {
    if (!user && core.sessionRef.current) void dismissNativePlayer();
  }, [user]);

  // Another device can take over what plays here.
  useEffect(
    () =>
      isActive
        ? enterLocalPlayback({
            read: () => sessionAsLeft(core, core.sessionRef.current),
            close: () => void dismissNativePlayer(),
          })
        : undefined,
    [isActive, core],
  );

  // The music player reads this to leave a remote's command to the video.
  useVideoSession(isActive);

  useEffect(() => {
    if (!isActive) return;
    const backSub = BackHandler.addEventListener("hardwareBackPress", () => {
      void dismissNativePlayer();
      return true;
    });
    return () => backSub.remove();
  }, [isActive]);

  const contextValue = useMemo(
    () => ({
      presentFromRequest: (
        req: PlayRequest,
        options?: { isCurrent?: () => boolean },
      ) => presentFromRequest(core, req, options),
      isActive,
    }),
    [isActive],
  );

  return (
    <NativePlayerContext.Provider value={contextValue}>
      {children}
      {/* The Android player overlays the screen without navigating, so the
          layouts' <SystemBars hidden={false} /> would re-show the bars. */}
      {isActive && Platform.OS === "android" && <SystemBars hidden />}
    </NativePlayerContext.Provider>
  );
};
