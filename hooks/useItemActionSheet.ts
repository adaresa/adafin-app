import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useActionSheet } from "@/hooks/useActionSheet";
import { useFavorite } from "@/hooks/useFavorite";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { useDownload } from "@/providers/DownloadProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";

// Containers take the same played call: the server marks every child.
const ACTION_SHEET_ITEM_TYPES: ReadonlySet<BaseItemKind> = new Set([
  "Movie",
  "Episode",
  "Video",
  "Series",
  "Season",
  "BoxSet",
  "Folder",
]);

/**
 * The long-press sheet of a media item: played, favorite and, offline,
 * deleting the download. Resolves once it closes, so an on-demand caller knows
 * when to unmount; an unsupported type resolves at once.
 */
export function useItemActionSheet(item: BaseItemDto) {
  const { t } = useTranslation();
  const { showActionSheetWithOptions } = useActionSheet();
  const markAsPlayedStatus = useMarkAsPlayed([item]);
  const { isFavorite, toggleFavorite } = useFavorite(item);
  const isOffline = useOfflineMode();
  const { deleteFile } = useDownload();

  return useCallback((): Promise<void> => {
    if (!item.Type || !ACTION_SHEET_ITEM_TYPES.has(item.Type)) {
      return Promise.resolve();
    }

    const options: string[] = [
      t("common.mark_as_played"),
      t("common.mark_as_not_played"),
      isFavorite
        ? t("music.track_options.remove_from_favorites")
        : t("music.track_options.add_to_favorites"),
      ...(isOffline ? [t("home.downloads.delete_download")] : []),
      t("common.cancel"),
    ];
    const cancelButtonIndex = options.length - 1;
    const destructiveButtonIndex = isOffline
      ? cancelButtonIndex - 1
      : undefined;

    return new Promise<void>((resolve) => {
      showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex,
          destructiveButtonIndex,
        },
        async (selectedIndex) => {
          if (selectedIndex === 0) {
            await markAsPlayedStatus(true);
          } else if (selectedIndex === 1) {
            await markAsPlayedStatus(false);
          } else if (selectedIndex === 2) {
            toggleFavorite();
          } else if (isOffline && selectedIndex === 3 && item.Id) {
            deleteFile(item.Id);
          }
          resolve();
        },
      );
    });
  }, [
    showActionSheetWithOptions,
    isFavorite,
    markAsPlayedStatus,
    toggleFavorite,
    isOffline,
    deleteFile,
    item.Id,
    item.Type,
    t,
  ]);
}
