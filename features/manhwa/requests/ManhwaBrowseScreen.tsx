import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SortChips, TitleGrid } from "@/features/search/TitleGrid";
import { BROWSE_MODES, type BrowseMode } from "./api";
import { useManhwaRequestSheet } from "./ManhwaRequestSheet";
import { requestCard } from "./ManhwaSearchSections";
import { useCover, useManhwaBrowse, useStanding } from "./queries";

const SORT_LABEL: Record<BrowseMode, string> = {
  popular: "adafin.search.genre_sort.popular",
  latest: "adafin.search.genre_sort.updated",
  new: "adafin.search.genre_sort.newest",
};

/**
 * The server's manhwa to request as a poster grid, in the order chosen: one
 * genre's, or all of them. A tap opens the request sheet.
 */
export function ManhwaBrowseScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ mode: string; genre?: string }>();
  const [mode, setMode] = useState<BrowseMode>(
    () => BROWSE_MODES.find((value) => value === params.mode) ?? "popular",
  );
  const browse = useManhwaBrowse(mode, true, params.genre);
  const standingOf = useStanding();
  const cover = useCover();
  const { open, sheet } = useManhwaRequestSheet();
  const [refreshing, setRefreshing] = useState(false);

  const items = browse.data?.items ?? [];
  const byId = new Map(items.map((title) => [`request:${title.id}`, title]));
  const failed =
    browse.isError || browse.stalled || browse.data?.unavailable === true;
  return (
    <TitleGrid
      name={params.genre ?? t("adafin.manhwa_requests.browse_all")}
      cards={items.map((title) =>
        requestCard(t, title, standingOf(title), cover(title.id)),
      )}
      onPress={(card) => {
        const title = byId.get(card.id);
        if (title) open(title);
      }}
      chips={
        <SortChips
          sorts={BROWSE_MODES}
          selected={mode}
          label={(value) => t(SORT_LABEL[value])}
          onSelect={setMode}
        />
      }
      loading={!failed && (browse.isPending || browse.data?.loading === true)}
      failedText={
        failed ? t("adafin.manhwa_requests.browse_failed") : undefined
      }
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        void browse.refetch().finally(() => setRefreshing(false));
      }}
    >
      {sheet}
    </TitleGrid>
  );
}
