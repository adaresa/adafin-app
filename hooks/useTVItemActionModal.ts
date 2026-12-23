import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { TideIconName } from "@/design/components/TideIcon";
import useRouter from "@/hooks/useAppRouter";
import { useMarkItemsPlayed } from "@/hooks/useMarkAsPlayed";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";

const itemTitle = ({ SeriesName, Name }: BaseItemDto) =>
  [SeriesName, Name].filter(Boolean).join(" · ");

/** A TV card's own menu, behind a long press on OK. */
export const useTVItemActionModal = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { showOptions } = useTVOptionModal();

  // A new function every render: through a ref, showItemActions stays stable
  // for the memoized TV rows and cards.
  const mark = useMarkItemsPlayed();
  const latestMark = useRef(mark);
  latestMark.current = mark;

  const showItemActions = useCallback(
    (item: BaseItemDto) => {
      const played = item.UserData?.Played ?? false;
      const actions: { label: string; icon: TideIconName; run: () => void }[] =
        [];
      const { SeriesId } = item;
      if (item.Type === "Episode" && SeriesId) {
        actions.push({
          label: t("adafin.home.menu_go_to_show"),
          icon: "show",
          run: () =>
            router.push({ pathname: "/series/[id]", params: { id: SeriesId } }),
        });
      }
      actions.push({
        label: played
          ? t("item_card.mark_unplayed")
          : t("item_card.mark_played"),
        icon: played ? "watchedFilled" : "watched",
        run: () => void latestMark.current([item], !played),
      });
      showOptions({
        title: item.Type === "Episode" ? itemTitle(item) : (item.Name ?? ""),
        options: actions.map(({ label, icon }, value) => ({
          label,
          icon,
          value,
          selected: false,
        })),
        onSelect: (index) => actions[index]?.run(),
        // The show's page would open under the panel's own route.
        deferApplyUntilDismissed: true,
      });
    },
    [t, router, showOptions],
  );

  return { showItemActions };
};
