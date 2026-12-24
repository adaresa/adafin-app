import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { Href } from "expo-router";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { episodeShort } from "@/features/detail/video/presentation";
import { useActionSheet } from "@/hooks/useActionSheet";
import { useMarkItemsPlayed } from "@/hooks/useMarkAsPlayed";
import { titleHref } from "./cards";
import type { HomeEntry } from "./feed";
import { useContinueHides } from "./useContinueHides";

// Shared by Home's Continue and Read's Continue reading; a removal shows in both.
export const useContinueMenu = ({
  open,
  row,
  playElsewhere,
}: {
  open: (href: Href) => void;
  /** Which row's words the removal uses. */
  row: "continue" | "continueReading";
  /** The entry that plays a video on a TV, where there is one. */
  playElsewhere?: (
    item: BaseItemDto,
  ) => { label: string; run: () => void } | undefined;
}) => {
  const { t } = useTranslation();
  const { showActionSheetWithOptions } = useActionSheet();
  const { hide } = useContinueHides();
  // A new function each render: read at the tap, so the row's cards don't draw
  // again with every render of the page.
  const mark = useMarkItemsPlayed();
  const markPlayed = useRef(mark);
  markPlayed.current = mark;

  return useCallback(
    /** `stays`: the title is still on screen after its removal, so say it is done. */
    (entry: HomeEntry, title: string, stays = false) => {
      const href = titleHref(entry);
      const goTo =
        entry.source === "manhwa"
          ? t("adafin.home.menu_go_to_series")
          : entry.item.Type === "Movie"
            ? t("adafin.home.menu_go_to_movie")
            : t("adafin.home.menu_go_to_show");
      const remove =
        row === "continue"
          ? t("adafin.home.remove_from_continue")
          : t("adafin.home.remove_from_continue_reading");
      // What the card plays. Names the episode: the sheet's title is the show.
      const watch =
        entry.source === "jellyfin" ? (entry.play ?? entry.item) : undefined;
      const episode =
        watch?.Type === "Episode" ? episodeShort(t, watch) : undefined;

      const actions: { label: string; run: () => void }[] = [];
      const elsewhere = watch && playElsewhere?.(watch);
      if (elsewhere) actions.push(elsewhere);
      if (href) actions.push({ label: goTo, run: () => open(href) });
      if (watch) {
        actions.push({
          label: episode
            ? t("adafin.home.menu_mark_episode_watched", { episode })
            : t("item_card.mark_played"),
          run: () => void markPlayed.current([watch], true),
        });
      }
      actions.push({
        label: remove,
        run: () => {
          hide(entry);
          if (!stays) return;
          toast.success(
            t(
              row === "continue"
                ? "adafin.home.removed_from_continue"
                : "adafin.home.removed_from_continue_reading",
            ),
          );
        },
      });
      showActionSheetWithOptions(
        {
          title,
          options: [...actions.map(({ label }) => label), t("common.cancel")],
          destructiveButtonIndex: actions.length - 1,
          cancelButtonIndex: actions.length,
        },
        (index) => {
          if (index !== undefined) actions[index]?.run();
        },
      );
    },
    [t, showActionSheetWithOptions, hide, open, row, playElsewhere],
  );
};
