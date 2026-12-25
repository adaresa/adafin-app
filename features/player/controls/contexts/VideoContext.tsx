/**
 * The player menu's subtitle and audio tracks. Jellyfin's list is the source of
 * truth; a pick resolves against mpv's real track list by identity, never by
 * position, which mis-selects once externals and embedded subs are reordered.
 */

import { File } from "expo-file-system";
import { useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import type React from "react";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { resolveRouteTrackIndexes } from "@/features/player/routeTrackIndexes";
import { isLocalSubtitleIndex } from "@/features/player/subtitleIndex";
import {
  buildAudioMenu,
  buildSubtitleMenu,
  type TrackMenuRow,
} from "@/features/player/trackMenu";
import useRouter from "@/hooks/useAppRouter";
import type { MpvAudioTrack } from "@/modules";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { getSubtitlesForItem } from "@/utils/atoms/downloadedSubtitles";
import { useSettings } from "@/utils/atoms/settings";
import {
  applyMpvSubtitleSelection,
  getExternalSubtitleUrl,
  isImageBasedSubtitle,
} from "@/utils/jellyfin/subtitleUtils";
import { tagOriginalAudioTrack } from "@/utils/jellyfin/trackLabel";
import { rememberSeriesTrackFromRow } from "@/utils/seriesTrackMemory";
import type { Track } from "../types";
import { usePlayerContext, usePlayerControls } from "./PlayerContext";

interface VideoContextProps {
  subtitleTracks: Track[] | null;
  audioTracks: Track[] | null;
}

const VideoContext = createContext<VideoContextProps | undefined>(undefined);

export const VideoProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => {
  const [subtitleTracks, setSubtitleTracks] = useState<Track[] | null>(null);
  const [audioTracks, setAudioTracks] = useState<Track[] | null>(null);

  const { tracksReady, mediaSource, downloadedItem, item } = usePlayerContext();
  const playerControls = usePlayerControls();
  const offline = useOfflineMode();
  const api = useAtomValue(apiAtom);
  const { t } = useTranslation();
  // A string, not `t`, so the track effect below keeps primitive dependencies.
  const originalAudioLabel = t("common.original_audio");
  const router = useRouter();
  const { settings } = useSettings();

  // A ref: `settings` changes identity on every write, and depending on it
  // would re-run the track fetch and blank the menus.
  const rememberRef = useRef<
    (kind: "audio" | "subtitle", row: TrackMenuRow) => void
  >(() => {});
  rememberRef.current = (kind, row) =>
    rememberSeriesTrackFromRow({ item, kind, row, settings });

  const { itemId, audioIndex, bitrateValue, subtitleIndex, playbackPosition } =
    useLocalSearchParams<{
      itemId: string;
      audioIndex: string;
      subtitleIndex: string;
      mediaSourceId: string;
      bitrateValue: string;
      playbackPosition: string;
    }>();

  const allSubs =
    mediaSource?.MediaStreams?.filter((s) => s.Type === "Subtitle") || [];
  const allAudio =
    mediaSource?.MediaStreams?.filter((s) => s.Type === "Audio") || [];
  // mpv lists only the file's own audio; the external streams Jellyfin lists
  // ahead of them never reach it.
  const fileAudio = allAudio.filter((s) => !s.IsExternal);

  const isTranscoding = Boolean(mediaSource?.TranscodingUrl);

  const { audioIndex: currentAudioIndex, subtitleIndex: currentSubtitleIndex } =
    resolveRouteTrackIndexes({
      audioIndex,
      subtitleIndex,
      offline,
      downloaded: downloadedItem?.userData,
    });

  // The cache may have been cleared.
  const localSubFiles = useMemo(() => {
    if (!Platform.isTV || !itemId) return [];
    return getSubtitlesForItem(itemId)
      .filter((s) => new File(s.filePath).exists)
      .map((s) => ({ name: s.name, filePath: s.filePath }));
  }, [itemId]);

  const isCurrentSubImageBased = useMemo(() => {
    if (subtitleIndex === "-1") return false;
    const currentSub = allSubs.find(
      (s) => s.Index?.toString() === subtitleIndex,
    );
    return currentSub ? isImageBasedSubtitle(currentSub) : false;
  }, [allSubs, subtitleIndex]);

  const replacePlayer = (params: {
    audioIndex?: string;
    subtitleIndex?: string;
  }) => {
    // A local sub exists only in the dying player: the server gets -1.
    const fallbackSubtitleIndex = isLocalSubtitleIndex(
      Number.parseInt(subtitleIndex, 10),
    )
      ? "-1"
      : subtitleIndex;
    const queryParams = new URLSearchParams({
      itemId: itemId ?? "",
      audioIndex: params.audioIndex ?? audioIndex,
      subtitleIndex: params.subtitleIndex ?? fallbackSubtitleIndex,
      mediaSourceId: mediaSource?.Id ?? "",
      bitrateValue: bitrateValue,
      playbackPosition: playbackPosition,
    }).toString();
    router.replace(`player/direct-player?${queryParams}` as any);
  };

  useEffect(() => {
    if (!tracksReady) return;

    // A restarted run must not be overwritten by a late commit from the old one.
    let cancelled = false;
    const commitSubtitleTracks = (next: Track[]) => {
      if (!cancelled) setSubtitleTracks(next);
    };
    const commitAudioTracks = (next: Track[]) => {
      if (!cancelled) setAudioTracks(next);
    };

    const fetchTracks = async () => {
      // A transcoded download holds only ONE audio track.
      const isOfflineTranscoded =
        offline && downloadedItem?.userData?.isTranscoded === true;

      if (isOfflineTranscoded) {
        const downloadedAudioIndex = downloadedItem.userData.audioStreamIndex;
        const downloadedTrack = allAudio.find(
          (a) => a.Index === downloadedAudioIndex,
        );

        if (downloadedTrack) {
          const audio: Track[] = [
            {
              name: tagOriginalAudioTrack(
                downloadedTrack.DisplayTitle || "Audio",
                downloadedTrack,
                originalAudioLabel,
              ),
              index: downloadedTrack.Index ?? 0,
              mpvIndex: 1, // Only track in file (MPV uses 1-based indexing)
              setTrack: () => {
                router.setParams({ audioIndex: String(downloadedTrack.Index) });
              },
            },
          ];
          commitAudioTracks(audio);
        } else {
          commitAudioTracks([]);
        }

        // An image sub chosen at download time is burned in: the builder
        // returns it as the only row.
        const subs: Track[] = buildSubtitleMenu(allSubs, {
          selectedIndex: currentSubtitleIndex,
          offLabel: "Disable",
          isTranscoding: false,
          offline: true,
          offlineTranscoded: {
            burnedInIndex: downloadedItem.userData.subtitleStreamIndex,
          },
          burnedInLabel: (subtitle) =>
            t("player.menu.subtitle_burned_in", { subtitle }),
          formatLabel: (s) => s.DisplayTitle || "Unknown",
        }).map((row) => ({
          name: row.label,
          index: row.index,
          mpvIndex: -1,
          setTrack: () => {
            if (row.kind === "burnedIn") return;
            rememberRef.current("subtitle", row);
            if (row.kind === "off") {
              playerControls.setSubtitleTrack(-1);
              router.setParams({ subtitleIndex: "-1" });
              return;
            }
            router.setParams({ subtitleIndex: String(row.index) });
            void applyMpvSubtitleSelection(playerControls, {
              subtitleStreams: allSubs,
              jellyfinSubtitleIndex: row.index,
              getExpectedExternalUrl: (s) =>
                getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }),
              isTranscoding,
            });
          },
        }));

        commitSubtitleTracks(subs);
        return;
      }

      const audioData = await playerControls.getAudioTracks().catch(() => null);
      if (cancelled) return;
      const playerAudio = (audioData as MpvAudioTrack[]) ?? [];

      const subs: Track[] = buildSubtitleMenu(allSubs, {
        selectedIndex: currentSubtitleIndex,
        offLabel: "Disable",
        isTranscoding,
        offline,
        // TV is the only surface that can download a sidecar mid-playback.
        localSubs: Platform.isTV ? localSubFiles : undefined,
        formatLabel: (s) => s.DisplayTitle || "Unknown",
      }).map((row) => ({
        name: row.label,
        index: row.index,
        mpvIndex: -1,
        isLocal: row.kind === "sidecar",
        localPath: row.localPath,
        setTrack: () => {
          rememberRef.current("subtitle", row);
          if (row.kind === "sidecar" && row.localPath) {
            playerControls.addSubtitleFile(row.localPath, true);
            router.setParams({ subtitleIndex: String(row.index) });
            return;
          }
          // To or away from a burned-in image sub needs the server.
          if (row.requiresReload) {
            replacePlayer({ subtitleIndex: String(row.index) });
            return;
          }
          if (row.kind === "off") {
            playerControls.setSubtitleTrack(-1);
            router.setParams({ subtitleIndex: "-1" });
            return;
          }
          router.setParams({ subtitleIndex: String(row.index) });
          void applyMpvSubtitleSelection(playerControls, {
            subtitleStreams: allSubs,
            jellyfinSubtitleIndex: row.index,
            getExpectedExternalUrl: (s) =>
              getExternalSubtitleUrl(s, { offline, basePath: api?.basePath }),
            isTranscoding,
          }).then((result) => {
            // Listed but not selectable here (burned in, never added).
            if (result.kind === "notFound" || result.kind === "burnedIn") {
              replacePlayer({ subtitleIndex: String(row.index) });
            }
          });
        },
      }));

      const audio: Track[] = buildAudioMenu(allAudio, {
        selectedIndex: currentAudioIndex,
        isTranscoding,
        formatLabel: (a) => a.DisplayTitle || "Unknown",
        originalLabel: originalAudioLabel,
      }).map((row) => {
        // Against the file's audio, not the rows: rows drop streams with no
        // Index and would shift every id below the gap.
        const position = fileAudio.findIndex((a) => a.Index === row.index);
        const mpvId =
          position < 0
            ? undefined
            : (playerAudio[position]?.id ?? position + 1);

        return {
          name: row.label,
          index: row.index,
          mpvIndex: mpvId ?? -1,
          setTrack: () => {
            rememberRef.current("audio", row);
            if (row.requiresReload || mpvId === undefined) {
              replacePlayer({ audioIndex: String(row.index) });
              return;
            }
            playerControls.setAudioTrack(mpvId);
            router.setParams({ audioIndex: String(row.index) });
          },
        };
      });

      commitSubtitleTracks(subs);
      commitAudioTracks(audio);
    };

    fetchTracks();
    return () => {
      cancelled = true;
    };
    // api?.basePath and isCurrentSubImageBased: setTrack closes over both.
  }, [
    tracksReady,
    mediaSource,
    offline,
    downloadedItem,
    itemId,
    api?.basePath,
    isCurrentSubImageBased,
    localSubFiles,
    currentSubtitleIndex,
    currentAudioIndex,
    originalAudioLabel,
  ]);

  return (
    <VideoContext.Provider value={{ subtitleTracks, audioTracks }}>
      {children}
    </VideoContext.Provider>
  );
};

export const useVideoContext = () => {
  const ctx = useContext(VideoContext);
  if (!ctx)
    throw new Error("useVideoContext must be used within VideoProvider");
  return ctx;
};
