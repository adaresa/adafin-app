import { type ReactElement, type ReactNode, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useSeerr } from "@/features/seerr/useSeerr";
import {
  type SeerrTitlesSource,
  useSeerrDiscoverTitles,
} from "@/features/seerr/useSeerrDiscoverTitles";
import type { CardModel } from "@/utils/media/cardModel";
import type { SeerrTitle } from "./model";
import { seerrShelfCards, targetOf } from "./resultRows";
import { TitleGrid, type TitleGridProps } from "./TitleGrid";
import { useRequestSheet } from "./useRequestSheet";

/**
 * A page of Seerr's titles, loading on as it scrolls. A tap opens the request
 * sheet, which also says when it's in the library already.
 */
export function SeerrTitleGrid({
  name,
  source,
  keep,
  keepOne,
  chips,
  failedText,
  empty,
  children,
}: {
  name: string;
  source: SeerrTitlesSource;
  /** Which of the titles to show, for a row that mixes films and shows. */
  keep?: (title: SeerrTitle) => boolean;
  /** `keep` leaves only films or only shows. */
  keepOne?: boolean;
  chips?: ReactElement;
  failedText: string;
  empty?: TitleGridProps["empty"];
  /** More sheets of the page's. */
  children?: ReactNode;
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
        // Only a page that mixes films and shows says which each is.
        source.id === "trending" && !keepOne,
      ),
    [titles.titles, keep, keepOne, source.id, t, seerrApi],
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
      empty={empty}
      refreshing={titles.refreshing}
      onRefresh={() => void titles.refetch()}
      loadingMore={titles.loadingMore}
      moreFailed={titles.moreFailed}
      onEndReached={titles.loadMore}
    >
      {sheet}
      {children}
    </TitleGrid>
  );
}
