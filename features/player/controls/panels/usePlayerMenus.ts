import { useLocalSearchParams } from "expo-router";
import { useAtom } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { SUBTITLE_SIZE } from "@/constants/Playback";
import { resolveRouteTrackIndexes } from "@/features/player/routeTrackIndexes";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { burnedInDownloadSubtitle } from "@/features/player/trackMenu";
import useRouter from "@/hooks/useAppRouter";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { audioTimingAtom } from "@/utils/atoms/audioTiming";
import { useSettings } from "@/utils/atoms/settings";
import {
  clampSubtitleTiming,
  subtitleTimingAtom,
} from "@/utils/atoms/subtitleTiming";
import { playerQualityOptions } from "@/utils/bitrate";
import { isBurnedInSubtitle } from "@/utils/jellyfin/subtitleUtils";
import {
  simpleTrackLabels,
  tagOriginalAudioTrack,
} from "@/utils/jellyfin/trackLabel";
import { usePlayerContext } from "../contexts/PlayerContext";
import { useVideoContext } from "../contexts/VideoContext";

export interface MenuOption {
  key: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}

/** What the player's panels offer, with what is playing marked. */
export const usePlayerMenus = () => {
  const { subtitleTracks, audioTracks } = useVideoContext();
  const { item, mediaSource, downloadedItem } = usePlayerContext();
  const { settings, updateSettings, pluginSettings } = useSettings();
  const router = useRouter();
  const isOffline = useOfflineMode();
  const { t } = useTranslation();
  const { subtitleIndex, audioIndex, bitrateValue, playbackPosition } =
    useLocalSearchParams<{
      audioIndex: string;
      subtitleIndex: string;
      bitrateValue: string;
      playbackPosition: string;
    }>();

  const selected = resolveRouteTrackIndexes({
    audioIndex,
    subtitleIndex,
    offline: isOffline,
    downloaded: downloadedItem?.userData,
  });

  // By language, as before playing; the server's full title only tells two alike apart.
  const labels = useMemo(() => {
    const named = new Map<number, string>();
    const streams = mediaSource?.MediaStreams ?? [];
    for (const type of ["Audio", "Subtitle"] as const) {
      const ofType = streams.filter((stream) => stream.Type === type);
      const simple = simpleTrackLabels(ofType);
      for (const stream of ofType) {
        const label = simple.get(stream.Index ?? -1);
        if (stream.Index === undefined || !label) continue;
        named.set(
          stream.Index,
          type === "Audio"
            ? tagOriginalAudioTrack(label, stream, t("common.original_audio"))
            : label,
        );
      }
    }
    return named;
  }, [mediaSource?.MediaStreams, t]);

  const audio: MenuOption[] = (audioTracks ?? []).map((track) => ({
    key: track.index.toString(),
    label: labels.get(track.index) ?? track.name,
    selected: selected.audioIndex === track.index,
    onPress: () => track.setTrack(),
  }));

  const subtitles: MenuOption[] = (subtitleTracks ?? []).map((track) => ({
    key: track.index.toString(),
    label:
      track.index === SUBTITLES_OFF
        ? t("player.subtitles_off")
        : (labels.get(track.index) ?? track.name),
    selected: selected.subtitleIndex === track.index,
    onPress: () => track.setTrack(),
  }));

  // A route that names no quality plays at the default one, marked as such.
  const quality: MenuOption[] = useMemo(
    () =>
      isOffline
        ? []
        : playerQualityOptions(
            t,
            bitrateValue,
            settings.defaultBitrate,
            item,
          ).map((option) => ({
            key: option.value,
            label: option.label,
            selected: option.selected,
            onPress: () => {
              const query = new URLSearchParams({
                itemId: item.Id ?? "",
                audioIndex: audioIndex ?? "",
                subtitleIndex: subtitleIndex ?? "",
                mediaSourceId: mediaSource?.Id ?? "",
                bitrateValue: option.value,
                playbackPosition: playbackPosition ?? "",
              }).toString();
              router.replace(`player/direct-player?${query}` as any);
            },
          })),
    [
      audioIndex,
      bitrateValue,
      isOffline,
      item,
      mediaSource?.Id,
      playbackPosition,
      router,
      settings.defaultBitrate,
      subtitleIndex,
      t,
    ],
  );

  const setSubtitleSize = useCallback(
    (size: number) => {
      const { min, max } = SUBTITLE_SIZE;
      updateSettings({
        subtitleSize: Math.round(Math.min(max, Math.max(min, size)) * 10) / 10,
      });
    },
    [updateSettings],
  );

  const [audioTiming, setAudioTiming] = useAtom(audioTimingAtom);
  const [timing, setTiming] = useAtom(subtitleTimingAtom);
  const shownSubtitle = mediaSource?.MediaStreams?.find(
    (stream) =>
      stream.Type === "Subtitle" && stream.Index === selected.subtitleIndex,
  );

  return {
    audio,
    subtitles,
    quality,
    subtitleSize: settings.subtitleSize,
    subtitleSizeLocked: pluginSettings?.subtitleSize?.locked === true,
    setSubtitleSize,
    audioTiming,
    // The iPhone's player has no way to move the sound.
    setAudioTiming:
      Platform.OS === "android"
        ? (seconds: number) => setAudioTiming(clampSubtitleTiming(seconds))
        : undefined,
    subtitleTiming: timing && timing.itemId === item.Id ? timing.seconds : 0,
    // Off has none to move, and burned in they are part of the picture.
    setSubtitleTiming:
      item.Id &&
      selected.subtitleIndex !== SUBTITLES_OFF &&
      !(shownSubtitle && isBurnedInSubtitle(shownSubtitle)) &&
      !(
        isOffline &&
        burnedInDownloadSubtitle(downloadedItem)?.Index ===
          selected.subtitleIndex
      )
        ? (seconds: number) =>
            setTiming({
              itemId: item.Id ?? "",
              seconds: clampSubtitleTiming(seconds),
            })
        : undefined,
  };
};
