import type {
  BaseItemDto,
  RemoteSubtitleInfo,
} from "@jellyfin/sdk/lib/generated-client";
import { getSubtitleApi } from "@jellyfin/sdk/lib/utils/api";
import { useMutation } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { Directory, File, Paths } from "expo-file-system";
import { useAtomValue } from "jotai";
import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import { isPlainFileName, safeNamePart } from "@/providers/Downloads/utils";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import {
  addDownloadedSubtitle,
  type DownloadedSubtitle,
} from "@/utils/atoms/downloadedSubtitles";
import { useSettings } from "@/utils/atoms/settings";
import { markExpectedError } from "@/utils/errors";
import {
  canSearchServerSubtitles,
  SubtitleSearchNotAllowedError,
} from "@/utils/jellyfin/subtitleSearchAccess";
import {
  OpenSubtitlesApi,
  type OpenSubtitlesResult,
} from "@/utils/opensubtitles/api";

export interface SubtitleSearchResult {
  id: string;
  name: string;
  providerName: string;
  format: string;
  language: string;
  communityRating?: number;
  downloadCount?: number;
  isHashMatch?: boolean;
  hearingImpaired?: boolean;
  aiTranslated?: boolean;
  machineTranslated?: boolean;
  fileId?: number;
  source: "jellyfin" | "opensubtitles";
}

interface UseRemoteSubtitlesOptions {
  itemId: string;
  item: BaseItemDto;
  mediaSourceId?: string | null;
}

function jellyfinToResult(sub: RemoteSubtitleInfo): SubtitleSearchResult {
  return {
    id: sub.Id ?? "",
    name: sub.Name ?? "Unknown",
    providerName: sub.ProviderName ?? "Unknown",
    format: sub.Format ?? "srt",
    language: sub.ThreeLetterISOLanguageName ?? "",
    communityRating: sub.CommunityRating ?? undefined,
    downloadCount: sub.DownloadCount ?? undefined,
    isHashMatch: sub.IsHashMatch ?? undefined,
    hearingImpaired: sub.HearingImpaired ?? undefined,
    aiTranslated: sub.AiTranslated ?? undefined,
    machineTranslated: sub.MachineTranslated ?? undefined,
    source: "jellyfin",
  };
}

function openSubtitlesToResult(
  sub: OpenSubtitlesResult,
): SubtitleSearchResult | null {
  const firstFile = sub.attributes.files[0];
  if (!firstFile) return null;

  return {
    id: sub.id,
    name:
      sub.attributes.release || sub.attributes.files[0]?.file_name || "Unknown",
    providerName: "OpenSubtitles",
    format: sub.attributes.format || "srt",
    language: sub.attributes.language,
    communityRating: sub.attributes.ratings,
    downloadCount: sub.attributes.download_count,
    isHashMatch: false,
    hearingImpaired: sub.attributes.hearing_impaired,
    aiTranslated: sub.attributes.ai_translated,
    machineTranslated: sub.attributes.machine_translated,
    fileId: firstFile.file_id,
    source: "opensubtitles",
  };
}

/**
 * Searches and downloads remote subtitles through Jellyfin's subtitle API,
 * falling back to OpenSubtitles directly when the server has no provider.
 */
export function useRemoteSubtitles({
  itemId,
  item,
  mediaSourceId: _mediaSourceId,
}: UseRemoteSubtitlesOptions) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  // Turning the lookup off keeps a stored key but stops direct client lookups.
  const openSubtitlesApiKey =
    settings.openSubtitlesEnabled === false
      ? undefined
      : settings.openSubtitlesApiKey?.trim();

  const hasOpenSubtitlesApiKey = Boolean(openSubtitlesApiKey);

  const openSubtitlesApi = useMemo(() => {
    if (!openSubtitlesApiKey) return null;
    return new OpenSubtitlesApi(openSubtitlesApiKey);
  }, [openSubtitlesApiKey]);

  const searchJellyfin = useCallback(
    async (language: string): Promise<SubtitleSearchResult[]> => {
      if (!api) throw new Error("API not available");

      const subtitleApi = getSubtitleApi(api);
      const response = await subtitleApi.searchRemoteSubtitles({
        itemId,
        language,
      });

      return (response.data || []).map(jellyfinToResult);
    },
    [api, itemId],
  );

  const searchOpenSubtitles = useCallback(
    async (language: string): Promise<SubtitleSearchResult[]> => {
      if (!openSubtitlesApi) {
        throw new Error("OpenSubtitles API key not configured");
      }

      const imdbId = item.ProviderIds?.Imdb;

      const params: Parameters<OpenSubtitlesApi["search"]>[0] = {
        languages: language,
      };

      if (imdbId) {
        params.imdbId = imdbId;
      } else {
        params.query = item.Name || "";
        params.year = item.ProductionYear || undefined;
      }

      if (item.Type === "Episode") {
        params.seasonNumber = item.ParentIndexNumber || undefined;
        params.episodeNumber = item.IndexNumber || undefined;
      }

      const response = await openSubtitlesApi.search(params);

      return response.data
        .map(openSubtitlesToResult)
        .filter((r): r is SubtitleSearchResult => r !== null);
    },
    [openSubtitlesApi, item],
  );

  /** Saves the subtitle to the server's library. */
  const downloadJellyfin = useCallback(
    async (subtitleId: string): Promise<void> => {
      if (!api) throw new Error("API not available");

      const subtitleApi = getSubtitleApi(api);
      await subtitleApi.downloadRemoteSubtitles({
        itemId,
        subtitleId,
      });
    },
    [api, itemId],
  );

  /**
   * Returns a local file in the cache directory (tvOS has permission issues
   * with documents). TV prefixes the name with the item id and persists the
   * metadata in MMKV; the phone keeps it for the session only.
   */
  const downloadOpenSubtitles = useCallback(
    async (
      fileId: number,
      result: SubtitleSearchResult,
    ): Promise<{ path: string; subtitle?: DownloadedSubtitle }> => {
      if (!openSubtitlesApi) {
        throw new Error("OpenSubtitles API key not configured");
      }

      const response = await openSubtitlesApi.download(fileId);
      // OpenSubtitles picks the name, and the destination is deleted before the
      // write: only its last segment is used, so the file stays in the cache.
      const suggestedFileName = response.file_name?.split(/[/\\]/).pop();
      const originalFileName = isPlainFileName(suggestedFileName)
        ? suggestedFileName
        : `subtitle_${fileId}.srt`;

      const subtitlesDir = new Directory(Paths.cache, "streamyfin-subtitles");

      if (!subtitlesDir.exists) {
        subtitlesDir.create();
      }

      const fileName = Platform.isTV
        ? `${safeNamePart(itemId)}_${originalFileName}`
        : originalFileName;

      const destination = new File(subtitlesDir, fileName);

      if (destination.exists) {
        destination.delete();
      }

      await File.downloadFileAsync(response.link, destination);

      if (Platform.isTV) {
        const subtitleMetadata: DownloadedSubtitle = {
          id: result.id,
          itemId,
          filePath: destination.uri,
          name: result.name,
          language: result.language,
          format: result.format,
          source: "opensubtitles",
          downloadedAt: Date.now(),
        };
        addDownloadedSubtitle(subtitleMetadata);
        return { path: destination.uri, subtitle: subtitleMetadata };
      }

      return { path: destination.uri };
    },
    [openSubtitlesApi, itemId],
  );

  const searchMutation = useMutation({
    mutationFn: async ({
      language,
      preferOpenSubtitles = false,
    }: {
      language: string;
      preferOpenSubtitles?: boolean;
    }) => {
      if (preferOpenSubtitles && hasOpenSubtitlesApiKey) {
        return searchOpenSubtitles(language);
      }

      // Without the subtitle management permission the server's search is a
      // 403, an answer about the account: don't ask.
      if (!canSearchServerSubtitles(user)) {
        if (hasOpenSubtitlesApiKey) return searchOpenSubtitles(language);
        throw markExpectedError(new SubtitleSearchNotAllowedError());
      }

      try {
        const results = await searchJellyfin(language);
        if (results.length === 0 && hasOpenSubtitlesApiKey) {
          return searchOpenSubtitles(language);
        }
        return results;
      } catch (error) {
        // No provider configured on the server.
        if (hasOpenSubtitlesApiKey) {
          return searchOpenSubtitles(language);
        }
        // The stored policy can be older than the server's.
        if (isAxiosError(error) && error.response?.status === 403) {
          throw markExpectedError(new SubtitleSearchNotAllowedError());
        }
        throw error;
      }
    },
  });

  const downloadMutation = useMutation({
    mutationFn: async (result: SubtitleSearchResult) => {
      if (result.source === "jellyfin") {
        await downloadJellyfin(result.id);
        return { type: "server" as const };
      }
      if (result.fileId) {
        const { path, subtitle } = await downloadOpenSubtitles(
          result.fileId,
          result,
        );
        return { type: "local" as const, path, subtitle };
      }
      throw new Error("Invalid subtitle result");
    },
  });

  return {
    hasOpenSubtitlesApiKey,
    isSearching: searchMutation.isPending,
    isDownloading: downloadMutation.isPending,
    searchError: searchMutation.error,
    downloadError: downloadMutation.error,
    searchResults: searchMutation.data,

    search: searchMutation.mutate,
    searchAsync: searchMutation.mutateAsync,
    download: downloadMutation.mutate,
    downloadAsync: downloadMutation.mutateAsync,
    reset: () => {
      searchMutation.reset();
      downloadMutation.reset();
    },
  };
}
