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
import { useAutoSubtitlesOnMute } from "@/features/player/controls/hooks";
import {
  isLocalSubtitleIndex,
  localSubtitleIndex,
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
import {
  getAdjacentStartTicks,
  getDefaultPlaySettings,
} from "@/utils/jellyfin/getDefaultPlaySettings";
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

/**
 * The JS player's tracks: audio and subtitle picks, the subtitle style, the
 * mute automation, and the TV's episode and subtitle extras. A pick the
 * stream cannot make re-opens the route with a new negotiation.
 */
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
  previousItem,
  nextItem,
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
  previousItem: BaseItemDto | null | undefined;
  nextItem: BaseItemDto | null | undefined;
  windowWidth: number;
  windowHeight: number;
}) => {
  const api = useAtomValue(apiAtom);
  const router = useRouter();

  /**
   * Opens the route again with new parameters, from the live position. The
   * decoder goes first: Expo Router holds both players for a moment, and two
   * decoders OOM low-RAM devices.
   */
  const reopen = useCallback(
    (params: Record<string, string>) => {
      videoRef.current?.destroy().catch(() => {});
      router.replace(
        `player/direct-player?${new URLSearchParams(params).toString()}` as any,
      );
    },
    [router],
  );

  /** A same-item re-negotiation with new tracks or quality. */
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
      // A transcode carries one audio track, a direct stream no external one:
      // either needs a new stream.
      const target = resolveAudioSwitch(stream?.mediaSource, index);
      if (target.reload) {
        replaceWithTrackSelection({ audioIndex: String(index) });
        return;
      }
      await videoRef.current?.setAudioTrack?.(target.mpvId);
    },
    [stream?.mediaSource, replaceWithTrackSelection],
  );

  /** Resolves a Jellyfin subtitle index against the engine's real track list, by identity. */
  const applySubtitleSelection = useCallback(
    async (jellyfinSubtitleIndex: number) =>
      applyMpvSubtitleSelection(videoRef.current, {
        subtitleStreams: stream?.mediaSource?.MediaStreams?.filter(
          (s) => s.Type === "Subtitle",
        ),
        jellyfinSubtitleIndex,
        getExpectedExternalUrl: (s) =>
          getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }),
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
      // A local subtitle was added by file: only the index is tracked.
      if (isLocalSubtitleIndex(index)) {
        setCurrentSubtitleIndex(index);
        return;
      }
      const isTranscoding = Boolean(stream?.mediaSource?.TranscodingUrl);
      const target = subtitleStreams.find((s) => s.Index === index);
      const current = subtitleStreams.find(
        (s) => s.Index === currentSubtitleIndex,
      );
      // Burned-in subtitles are pixels: to one or away from one needs the server.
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
      // Listed but not selectable here (burned in, never added): the server's job.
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

  // The spoken language, for the automatic subtitle pick: with no pick yet,
  // the source's default.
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

  /** TV: the next or previous episode, with the live track picks. */
  const goToAdjacentItem = useCallback(
    (target: BaseItemDto | null | undefined) => {
      if (!target || !settings) return;
      const {
        mediaSource,
        audioIndex: targetAudio,
        subtitleIndex: targetSubtitle,
      } = getDefaultPlaySettings(target, settings, {
        indexes: {
          subtitleIndex: currentSubtitleIndex,
          audioIndex: currentAudioIndex,
        },
        source: stream?.mediaSource ?? undefined,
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
  const goToPreviousItem = useCallback(
    () => goToAdjacentItem(previousItem),
    [goToAdjacentItem, previousItem],
  );
  const goToNextItem = useCallback(() => {
    if (!isPlaybackStopped) goToAdjacentItem(nextItem);
  }, [goToAdjacentItem, nextItem, isPlaybackStopped]);

  /** TV: a client-side downloaded subtitle. */
  const addSubtitleFile = useCallback(
    async (path: string) => {
      // The live index is this file's own local index, set before the add:
      // the onTracksReady re-apply resolves it to notFound and leaves it.
      const locals = itemId ? getSubtitlesForItem(itemId) : [];
      const pos = locals.findIndex((s) => s.filePath === path);
      setCurrentSubtitleIndex(localSubtitleIndex(Math.max(pos, 0)));
      await videoRef.current?.addSubtitleFile?.(path, true);
    },
    [itemId],
  );

  /** TV: a new negotiation after a server-side subtitle download. */
  const handleRefreshSubtitleTracks = useCallback(async (): Promise<
    MediaStream[]
  > => {
    if (!refetchStreamRef.current) return [];
    setTracksReady(false);
    const newStream = await refetchStreamRef.current();
    // A modal can call it after the player has gone.
    if (!isMounted || !newStream) return [];
    setStream(newStream);
    return (
      newStream.mediaSource?.MediaStreams?.filter(
        (s) => s.Type === "Subtitle",
      ) ?? []
    );
  }, [isMounted]);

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
    const effectiveScale = getEffectiveSubtitleScale(
      settings.subtitleSize,
      videoStream?.Width,
      videoStream?.Height,
      windowWidth * PixelRatio.get(),
      windowHeight * PixelRatio.get(),
      getActivePlayerType(settings),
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
  }, [tracksReady, settings, stream?.mediaSource, windowWidth, windowHeight]);

  // TV: the downloaded subtitles join the track list, unselected.
  useEffect(() => {
    if (!Platform.isTV || !isVideoLoaded || !videoRef.current || !itemId)
      return;
    const preloadLocalSubtitles = async () => {
      for (const sub of getSubtitlesForItem(itemId)) {
        // The cache may have been cleared.
        if (!new File(sub.filePath).exists) continue;
        await videoRef.current?.addSubtitleFile?.(sub.filePath, false);
      }
    };
    preloadLocalSubtitles();
  }, [isVideoLoaded, itemId]);

  return {
    subtitleStreams,
    applySubtitleSelection,
    handleAudioIndexChange,
    handleSubtitleIndexChange,
    handleBitrateChange,
    autoSubtitleNotice,
    clearAutoSubtitleNotice,
    goToPreviousItem,
    goToNextItem,
    addSubtitleFile,
    handleRefreshSubtitleTracks,
  };
};
