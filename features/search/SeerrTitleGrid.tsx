import { type ReactElement, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSeerr } from "@/features/seerr/useSeerr";
import {
  type SeerrTitlesSource,
  useSeerrDiscoverTitles,
} from "@/features/seerr/useSeerrDiscoverTitles";
import type { CardModel } from "@/utils/media/cardModel";
import type { SeerrTitle } from "./model";
import { seerrShelfCards, targetOf } from "./resultRows";
import { TitleGrid } from "./TitleGrid";
import { useRequestSheet } from "./useRequestSheet";

/**
 * A page of Seerr's titles, loading on as it scrolls. A tap opens the request
 * sheet, which also says when it's in the library already.
 */
export function SeerrTitleGrid({
  name,
  source,
  keep,
  chips,
  failedText,
}: {
  name: string;
  source: SeerrTitlesSource;
  /** Which of the titles to show, for a row that mixes films and shows. */
  keep?: (title: SeerrTitle) => boolean;
  chips?: ReactElement;
  failedText: string;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const { open: openSheet, sheet } = useRequestSheet();
  const titles = useSeerrDiscoverTitles(source);

  const { cards, byKey } = useMemo(
    () =>
      seerrShelfCards(
        keep ? titles.titles.filter(keep) : titles.titles,
        t,
        seerrApi,
      ),
    [titles.titles, keep, t, seerrApi],
  );
  const onPress = useCallback(
    (card: CardModel) => {
      const entry = byKey.get(card.id);
      if (entry) openSheet(targetOf(entry));
    },
    [byKey, openSheet],
  );

  return (
    <TitleGrid
      name={name}
      cards={cards}
      onPress={onPress}
      chips={chips}
      loading={titles.isLoading}
      failedText={titles.failed ? failedText : undefined}
      refreshing={titles.refreshing}
      onRefresh={() => void titles.refetch()}
      loadingMore={titles.loadingMore}
      onEndReached={titles.loadMore}
    >
      {sheet}
    </TitleGrid>
  );
}
