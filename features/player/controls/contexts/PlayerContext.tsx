import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client";
import React, {
  createContext,
  type MutableRefObject,
  type ReactNode,
  useContext,
  useMemo,
} from "react";
import type { MpvPlayerViewRef, SubtitleStyleConfig } from "@/modules";
import type { DownloadedItem } from "@/providers/Downloads/types";

interface PlayerContextProps {
  playerRef: MutableRefObject<MpvPlayerViewRef | null>;
  item: BaseItemDto;
  mediaSource: MediaSourceInfo | null | undefined;
  isVideoLoaded: boolean;
  tracksReady: boolean;
  downloadedItem: DownloadedItem | null;
}

const PlayerContext = createContext<PlayerContextProps | undefined>(undefined);

interface PlayerProviderProps {
  children: ReactNode;
  playerRef: MutableRefObject<MpvPlayerViewRef | null>;
  item: BaseItemDto;
  mediaSource: MediaSourceInfo | null | undefined;
  isVideoLoaded: boolean;
  tracksReady: boolean;
  downloadedItem?: DownloadedItem | null;
}

export const PlayerProvider: React.FC<PlayerProviderProps> = ({
  children,
  playerRef,
  item,
  mediaSource,
  isVideoLoaded,
  tracksReady,
  downloadedItem = null,
}) => {
  const value = useMemo(
    () => ({
      playerRef,
      item,
      mediaSource,
      isVideoLoaded,
      tracksReady,
      downloadedItem,
    }),
    [playerRef, item, mediaSource, isVideoLoaded, tracksReady, downloadedItem],
  );

  return (
    <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
  );
};

export const usePlayerContext = () => {
  const context = useContext(PlayerContext);
  if (!context)
    throw new Error("usePlayerContext must be used within PlayerProvider");
  return context;
};

export const usePlayerControls = () => {
  const { playerRef } = usePlayerContext();

  return {
    getSubtitleTracks: async () => {
      return playerRef.current?.getSubtitleTracks?.() ?? null;
    },
    setSubtitleTrack: (trackId: number) => {
      playerRef.current?.setSubtitleTrack?.(trackId);
    },
    disableSubtitles: () => {
      playerRef.current?.disableSubtitles?.();
    },
    addSubtitleFile: (url: string, select = true) => {
      playerRef.current?.addSubtitleFile?.(url, select);
    },

    getAudioTracks: async () => {
      return playerRef.current?.getAudioTracks?.() ?? null;
    },
    setAudioTrack: (trackId: number) => {
      playerRef.current?.setAudioTrack?.(trackId);
    },

    play: () => playerRef.current?.play?.(),
    pause: () => playerRef.current?.pause?.(),
    seekTo: (position: number) => playerRef.current?.seekTo?.(position),
    seekBy: (offset: number) => playerRef.current?.seekBy?.(offset),
    setSpeed: (speed: number) => playerRef.current?.setSpeed?.(speed),

    setSubtitleScale: (scale: number) =>
      playerRef.current?.setSubtitleScale?.(scale),
    setSubtitlePosition: (position: number) =>
      playerRef.current?.setSubtitlePosition?.(position),
    setSubtitleAlignY: (alignment: "top" | "center" | "bottom") =>
      playerRef.current?.setSubtitleAlignY?.(alignment),
    setSubtitleStyle: (style: SubtitleStyleConfig) =>
      playerRef.current?.setSubtitleStyle?.(style),

    startPictureInPicture: () => playerRef.current?.startPictureInPicture?.(),
    stopPictureInPicture: () => playerRef.current?.stopPictureInPicture?.(),
  };
};
