import type {
  BaseItemDto,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client";
import { File } from "expo-file-system";
import { useAtomValue } from "jotai";
import {
  type MutableRefObject,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
} from "react";
import { PixelRatio, Platform } from "react-native";
import { adjacentTracks } from "@/features/player/adjacentTracks";
import { useAutoSubtitlesOnMute } from "@/features/player/controls/hooks";
import { subtitleSizeLimitAtom } from "@/features/player/controls/hooks/useRaisedSubtitles";
import {
  isLocalSubtitleIndex,
  localSubtitleIndex,
  localSubtitlePosition,
  toServerSubtitleIndex,
} from "@/features/player/subtitleIndex";
import {
  applySubtitleStyle,
  buildSubtitleStyle,
} from "@/features/player/subtitleStyle";
import useRouter from "@/hooks/useAppRouter";
import type { MpvPlayerViewRef } from "@/modules";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getSubtitlesForItem } from "@/utils/atoms/downloadedSubtitles";
import { getActivePlayerType, type Settings } from "@/utils/atoms/settings";
import type { BitrateRequest } from "@/utils/bitrate";
import { getAdjacentStartTicks } from "@/utils/jellyfin/getDefaultPlaySettings";
import {
  applyMpvSubtitleSelection,
  getExternalSubtitleUrl,
  isImageBasedSubtitle,
  resolveAudioSwitch,
} from "@/utils/jellyfin/subtitleUtils";
import {
  getEffectiveSubtitleMarginY,
  getEffectiveSubtitleScale,
} from "@/utils/subtitles";
import type { DirectStream } from "./useDirectPlayerMedia";

/** The saved subtitles in the menu's order: the cache may have been cleared. */
const savedSubtitlePaths = (itemId: string): string[] =>
  getSubtitlesForItem(itemId)
    .map((sub) => sub.filePath)
    .filter((path) => new File(path).exists);

/** A pick the stream cannot make re-opens the route with a new negotiation. */
export const useDirectPlayerTracks = ({
  videoRef,
  stream,
  setStream,
  refetchStreamRef,
  item,
  itemId,
  offline,
  settings,
  serverVersion,
  bitrateValue,
  effectiveBitrateValue,
  currentAudioIndex,
  setCurrentAudioIndex,
  currentSubtitleIndex,
  setCurrentSubtitleIndex,
  getSessionPositionTicks,
  isMuted,
  tracksReady,
  setTracksReady,
  isPipMode,
  isVideoLoaded,
  isMounted,
  isPlaybackStopped,
  windowWidth,
  windowHeight,
}: {
  videoRef: RefObject<MpvPlayerViewRef | null>;
  stream: DirectStream | null;
  setStream: (stream: DirectStream | null) => void;
  refetchStreamRef: MutableRefObject<
    (() => Promise<DirectStream | null>) | null
  >;
  item: BaseItemDto | null;
  itemId: string;
  offline: boolean;
  settings: Settings;
  serverVersion: string | null | undefined;
  bitrateValue: BitrateRequest;
  effectiveBitrateValue: BitrateRequest;
  currentAudioIndex: number | undefined;
  setCurrentAudioIndex: (index: number | undefined) => void;
  currentSubtitleIndex: number;
  setCurrentSubtitleIndex: (index: number) => void;
  getSessionPositionTicks: () => number;
  isMuted: boolean;
  tracksReady: boolean;
  setTracksReady: (ready: boolean) => void;
  isPipMode: boolean;
  isVideoLoaded: boolean;
  isMounted: boolean;
  isPlaybackStopped: boolean;
  windowWidth: number;
  windowHeight: number;
}) => {
  const api = useAtomValue(apiAtom);
  const router = useRouter();

  // The decoder goes first: Expo Router holds both players a moment, and two OOM low-RAM devices.
  const reopen = useCallback(
    (params: Record<string, string>) => {
      videoRef.current?.destroy().catch(() => {});
      router.replace(
        `player/direct-player?${new URLSearchParams(params).toString()}` as any,
      );
    },
    [router],
  );

  const replaceWithTrackSelection = useCallback(
    (params: {
      subtitleIndex?: string;
      audioIndex?: string;
      bitrateValue?: string;
    }) =>
      reopen({
        itemId: item?.Id ?? "",
        audioIndex: params.audioIndex ?? String(currentAudioIndex ?? ""),
        // A local subtitle lives only in the dying player: ask for none.
        subtitleIndex:
          params.subtitleIndex ??
          String(toServerSubtitleIndex(currentSubtitleIndex)),
        mediaSourceId: stream?.mediaSource?.Id ?? "",
        bitrateValue: params.bitrateValue ?? effectiveBitrateValue.toString(),
        playbackPosition: getSessionPositionTicks().toString(),
      }),
    [
      reopen,
      item?.Id,
      currentAudioIndex,
      currentSubtitleIndex,
      stream?.mediaSource?.Id,
      effectiveBitrateValue,
      getSessionPositionTicks,
    ],
  );

  const handleAudioIndexChange = useCallback(
    async (index: number) => {
      setCurrentAudioIndex(index);
      const target = resolveAudioSwitch(stream?.mediaSource, index);
      if (target.reload) {
        replaceWithTrackSelection({ audioIndex: String(index) });
        return;
      }
      await videoRef.current?.setAudioTrack?.(target.mpvId);
    },
    [stream?.mediaSource, replaceWithTrackSelection],
  );

  const applySubtitleSelection = useCallback(
    async (jellyfinSubtitleIndex: number) =>
      applyMpvSubtitleSelection(videoRef.current, {
        subtitleStreams: stream?.mediaSource?.MediaStreams?.filter(
          (s) => s.Type === "Subtitle",
        ),
        jellyfinSubtitleIndex,
        getExpectedExternalUrl: (s) =>
          getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }),
        isTranscoding: Boolean(stream?.mediaSource?.TranscodingUrl),
      }),
    [stream?.mediaSource, offline, api?.basePath],
  );

  const handleBitrateChange = useCallback(
    (bitrate: BitrateRequest | undefined) => {
      replaceWithTrackSelection({ bitrateValue: bitrate?.toString() ?? "" });
    },
    [replaceWithTrackSelection],
  );

  const subtitleStreams = useMemo(
    () =>
      stream?.mediaSource?.MediaStreams?.filter((s) => s.Type === "Subtitle") ??
      [],
    [stream?.mediaSource],
  );

  const handleSubtitleIndexChange = useCallback(
    async (index: number) => {
      if (isLocalSubtitleIndex(index)) {
        setCurrentSubtitleIndex(index);
        return;
      }
      const isTranscoding = Boolean(stream?.mediaSource?.TranscodingUrl);
      const target = subtitleStreams.find((s) => s.Index === index);
      const current = subtitleStreams.find(
        (s) => s.Index === currentSubtitleIndex,
      );
      // Burned-in subtitles are pixels: switching to or from one needs the server.
      if (
        isTranscoding &&
        ((target && isImageBasedSubtitle(target)) ||
          (current && isImageBasedSubtitle(current)))
      ) {
        replaceWithTrackSelection({ subtitleIndex: String(index) });
        return;
      }
      setCurrentSubtitleIndex(index);
      const result = await applySubtitleSelection(index);
      if (result.kind === "notFound" || result.kind === "burnedIn") {
        replaceWithTrackSelection({ subtitleIndex: String(index) });
      }
    },
    [
      applySubtitleSelection,
      replaceWithTrackSelection,
      stream?.mediaSource,
      subtitleStreams,
      currentSubtitleIndex,
    ],
  );

  const currentAudioLanguage = useMemo(() => {
    const audioStreams =
      stream?.mediaSource?.MediaStreams?.filter((s) => s.Type === "Audio") ??
      [];
    if (audioStreams.length === 0) return undefined;
    const selected =
      currentAudioIndex !== undefined
        ? audioStreams.find((s) => s.Index === currentAudioIndex)
        : undefined;
    if (selected) return selected.Language;
    const defaultIndex = stream?.mediaSource?.DefaultAudioStreamIndex;
    return (
      audioStreams.find((s) => s.Index === defaultIndex)?.Language ??
      audioStreams.find((s) => s.IsDefault)?.Language ??
      audioStreams[0]?.Language
    );
  }, [stream?.mediaSource, currentAudioIndex]);

  const { notice: autoSubtitleNotice, clearNotice: clearAutoSubtitleNotice } =
    useAutoSubtitlesOnMute({
      enabled: settings.subtitlesOnMute,
      allowStreamRestart: settings.subtitlesOnMuteAllowRestart,
      isMuted,
      tracksReady,
      isPipMode,
      itemId: item?.Id ?? undefined,
      currentSubtitleIndex,
      subtitleStreams,
      isTranscoding: Boolean(stream?.mediaSource?.TranscodingUrl),
      preferredLanguage:
        settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName,
      audioLanguage: currentAudioLanguage,
      onSelect: handleSubtitleIndexChange,
    });

  const goToItem = useCallback(
    (target: BaseItemDto) => {
      if (isPlaybackStopped || !settings) return;
      const {
        mediaSource,
        audioIndex: targetAudio,
        subtitleIndex: targetSubtitle,
      } = adjacentTracks({
        item: target,
        settings,
        previous: {
          subtitleIndex: isLocalSubtitleIndex(currentSubtitleIndex)
            ? undefined
            : currentSubtitleIndex,
          audioIndex: currentAudioIndex,
        },
        playing: stream?.mediaSource,
        offline,
      });
      reopen({
        itemId: target.Id ?? "",
        audioIndex: targetAudio?.toString() ?? "",
        subtitleIndex: targetSubtitle?.toString() ?? "",
        mediaSourceId: mediaSource?.Id ?? "",
        bitrateValue: bitrateValue?.toString() ?? "",
        playbackPosition:
          getAdjacentStartTicks(
            target,
            mediaSource,
            offline,
            serverVersion,
          )?.toString() ?? "",
      });
    },
    [
      isPlaybackStopped,
      settings,
      currentSubtitleIndex,
      currentAudioIndex,
      stream?.mediaSource,
      bitrateValue,
      reopen,
      offline,
      serverVersion,
    ],
  );
  const addSubtitleFile = useCallback(
    async (path: string) => {
      // Set before the add: the onTracksReady re-apply resolves it to notFound and leaves it.
      const pos = itemId ? savedSubtitlePaths(itemId).indexOf(path) : -1;
      setCurrentSubtitleIndex(localSubtitleIndex(Math.max(pos, 0)));
      await videoRef.current?.addSubtitleFile?.(path, true);
    },
    [itemId],
  );

  const handleRefreshSubtitleTracks = useCallback(async (): Promise<
    MediaStream[]
  > => {
    if (!refetchStreamRef.current) return [];
    setTracksReady(false);
    const newStream = await refetchStreamRef.current();
    if (!isMounted || !newStream) return [];
    setStream(newStream);
    return (
      newStream.mediaSource?.MediaStreams?.filter(
        (s) => s.Type === "Subtitle",
      ) ?? []
    );
  }, [isMounted]);

  const sizeLimit = useAtomValue(subtitleSizeLimitAtom);
  const subtitleSize = Math.min(settings.subtitleSize, sizeLimit);

  // After the tracks are listed: on load is too early for ASS overrides on Android.
  useEffect(() => {
    if (!tracksReady || !videoRef.current) return;
    const videoStream = stream?.mediaSource?.MediaStreams?.find(
      (mediaStream) => mediaStream.Type === "Video",
    );
    const effectiveMarginY =
      settings.subtitleMarginY === undefined
        ? undefined
        : getEffectiveSubtitleMarginY(settings.subtitleMarginY);
    const subtitleStream = stream?.mediaSource?.MediaStreams?.find(
      (mediaStream) =>
        mediaStream.Type === "Subtitle" &&
        mediaStream.Index === currentSubtitleIndex,
    );
    const effectiveScale = getEffectiveSubtitleScale(
      subtitleSize,
      videoStream?.Width,
      videoStream?.Height,
      windowWidth * PixelRatio.get(),
      windowHeight * PixelRatio.get(),
      getActivePlayerType(settings),
      !!subtitleStream && isImageBasedSubtitle(subtitleStream),
    );
    void applySubtitleStyle(
      videoRef.current,
      buildSubtitleStyle(settings, {
        scale: effectiveScale,
        marginY: effectiveMarginY,
      }),
    ).catch((error: unknown) => {
      console.error("Failed to apply subtitle settings:", error);
    });
  }, [
    tracksReady,
    settings,
    subtitleSize,
    currentSubtitleIndex,
    stream?.mediaSource,
    windowWidth,
    windowHeight,
  ]);

  useEffect(() => {
    if (!Platform.isTV || !isVideoLoaded || !videoRef.current || !itemId)
      return;
    const preloadLocalSubtitles = async () => {
      const paths = savedSubtitlePaths(itemId);
      // The one picked before playing goes last: mpv shows the last file added, asked to or not.
      const picked = isLocalSubtitleIndex(currentSubtitleIndex)
        ? paths[localSubtitlePosition(currentSubtitleIndex)]
        : undefined;
      for (const path of paths) {
        if (path !== picked)
          await videoRef.current?.addSubtitleFile?.(path, false);
      }
      if (picked) await videoRef.current?.addSubtitleFile?.(picked, true);
    };
    preloadLocalSubtitles();
  }, [isVideoLoaded, itemId]);

  return {
    applySubtitleSelection,
    handleAudioIndexChange,
    handleSubtitleIndexChange,
    handleBitrateChange,
    autoSubtitleNotice,
    clearAutoSubtitleNotice,
    goToItem,
    addSubtitleFile,
    handleRefreshSubtitleTracks,
  };
};
