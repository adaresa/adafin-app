import type { Href } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useActionSheet } from "@/hooks/useActionSheet";
import { titleHref } from "./cards";
import type { HomeEntry } from "./feed";
import { useContinueHides } from "./useContinueHides";

/**
 * A Continue card's long press (M10): a menu with the title's page and
 * Remove from Continue. Removing keeps the progress; the title comes back
 * with new activity (`continueHides.ts`). Home's Continue and Read's
 * Continue reading share it, and a removal shows in both.
 */
export const useContinueMenu = ({
  open,
  row,
}: {
  open: (href: Href) => void;
  /** Which row's words the removal uses. */
  row: "continue" | "continueReading";
}) => {
  const { t } = useTranslation();
  const { showActionSheetWithOptions } = useActionSheet();
  const { hide } = useContinueHides();

  return useCallback(
    (entry: HomeEntry, title: string) => {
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
      const options = [...(href ? [goTo] : []), remove, t("common.cancel")];
      const removeIndex = href ? 1 : 0;
      showActionSheetWithOptions(
        {
          title,
          options,
          destructiveButtonIndex: removeIndex,
          cancelButtonIndex: options.length - 1,
        },
        (index) => {
          if (href && index === 0) open(href);
          else if (index === removeIndex) hide(entry);
        },
      );
    },
    [t, showActionSheetWithOptions, hide, open, row],
  );
};
