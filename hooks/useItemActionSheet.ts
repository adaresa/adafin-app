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

/** An entry a page adds, under the played ones. */
export interface ItemAction {
  label: string;
  run: () => void;
}

/**
 * The long-press sheet of a media item: played, favorite and, offline,
 * deleting the download. Resolves once it closes, so an on-demand caller knows
 * when to unmount; an unsupported type resolves at once.
 */
export function useItemActionSheet(
  item: BaseItemDto,
  /** Asked when the sheet opens. */
  extraActions?: () => readonly ItemAction[],
) {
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

    const actions: { label: string; run: () => unknown }[] = [
      {
        label: t("item_card.mark_played"),
        run: () => markAsPlayedStatus(true),
      },
      {
        label: t("item_card.mark_unplayed"),
        run: () => markAsPlayedStatus(false),
      },
      ...(extraActions?.() ?? []),
      {
        label: isFavorite
          ? t("music.track_options.remove_from_favorites")
          : t("music.track_options.add_to_favorites"),
        run: toggleFavorite,
      },
    ];
    if (isOffline) {
      actions.push({
        label: t("home.downloads.delete_download"),
        run: () => {
          if (item.Id) deleteFile(item.Id);
        },
      });
    }

    return new Promise<void>((resolve) => {
      showActionSheetWithOptions(
        {
          options: [...actions.map(({ label }) => label), t("common.cancel")],
          cancelButtonIndex: actions.length,
          destructiveButtonIndex: isOffline ? actions.length - 1 : undefined,
        },
        async (selectedIndex) => {
          if (selectedIndex !== undefined) await actions[selectedIndex]?.run();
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
    extraActions,
    t,
  ]);
}
