import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Track } from "@/features/player/controls/types";
import {
  type SubtitleSearchResult,
  useRemoteSubtitles,
} from "@/hooks/useRemoteSubtitles";
import { useSettings } from "@/utils/atoms/settings";
import { subtitleSearchErrorMessage } from "@/utils/jellyfin/subtitleSearchAccess";
import { COMMON_SUBTITLE_LANGUAGES } from "@/utils/opensubtitles/api";
import { createSubmission } from "@/utils/submission";

/** Jellyfin needs a moment to take in a subtitle it downloaded. */
const NEW_TRACK_WAIT_MS = 5000;
/** Each look opens the stream anew. */
const NEW_TRACK_ATTEMPTS = 2;

export interface TVSubtitleSearchRequest {
  item: BaseItemDto;
  mediaSourceId?: string | null;
  /** The subtitles the video had, by index: a new one is what was downloaded. */
  knownTracks: number[];
  refreshTracks?: () => Promise<Track[]>;
  /** A subtitle saved on this TV instead of on the server. */
  addFile: (path: string) => void;
}

/** Finds subtitles online, downloads one, and hands over what shows it. */
export function useTVSubtitleSearch(
  {
    item,
    mediaSourceId,
    knownTracks,
    refreshTracks,
    addFile,
  }: TVSubtitleSearchRequest,
  onFound: (show: () => void) => void,
) {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const remote = useRemoteSubtitles({
    itemId: item.Id ?? "",
    item,
    mediaSourceId,
  });
  const { search, downloadAsync } = remote;
  const [language, setLanguage] = useState(
    settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName ??
      COMMON_SUBTITLE_LANGUAGES[0].code,
  );
  const [downloading, setDownloading] = useState<SubtitleSearchResult | null>(
    null,
  );
  const [failed, setFailed] = useState(false);
  // Android TV can deliver one select twice in a batch (see useAppRouter).
  const submission = useRef(createSubmission()).current;
  const open = useRef(true);

  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  useEffect(() => {
    search({ language });
  }, [search, language]);

  const newTrack = async (): Promise<Track | undefined> => {
    for (let attempt = 0; attempt < NEW_TRACK_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, NEW_TRACK_WAIT_MS));
      if (!open.current) return undefined;
      const track = (await refreshTracks?.())?.find(
        ({ index }) => !knownTracks.includes(index),
      );
      if (track) return track;
    }
    return undefined;
  };

  const download = async (result: SubtitleSearchResult) => {
    if (!submission.start()) return;
    setDownloading(result);
    setFailed(false);
    try {
      const got = await downloadAsync(result);
      if (!open.current) return;
      if (got.type === "local") {
        const { path } = got;
        if (!path) throw new Error("The subtitle file is missing");
        onFound(() => addFile(path));
        return;
      }
      const track = await newTrack();
      if (!open.current) return;
      if (!track) throw new Error("The new subtitle did not show up");
      onFound(track.setTrack);
    } catch {
      setFailed(true);
    } finally {
      submission.finish();
      setDownloading(null);
    }
  };

  return {
    language,
    setLanguage,
    searching: remote.isSearching,
    results: remote.searchResults ?? [],
    downloading,
    download,
    error: failed
      ? t("player.subtitle_apply_failed")
      : remote.searchError
        ? subtitleSearchErrorMessage(
            remote.searchError,
            remote.hasOpenSubtitlesApiKey,
            t,
          )
        : null,
  };
}
