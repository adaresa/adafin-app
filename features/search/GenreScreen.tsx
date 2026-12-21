import { useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  GENRE_SORTS,
  type GenreSort,
  genreMediaOf,
  genreQuery,
  genreSliderType,
} from "./genres";
import { SeerrTitleGrid } from "./SeerrTitleGrid";
import { SortChips } from "./TitleGrid";

const SORT_LABEL: Record<GenreSort, string> = {
  popular: "adafin.search.genre_sort.popular",
  top_rated: "adafin.search.genre_sort.top_rated",
  newest: "adafin.search.genre_sort.newest",
};

/** One genre's films or shows from Seerr, in the order chosen. */
export function GenreScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{
    genreId: string;
    name?: string;
    type?: string;
  }>();
  const genreId = params.genreId ?? "";
  const media = genreMediaOf(params.type);
  const [sort, setSort] = useState<GenreSort>("popular");
  // Today's date only changes the query once a day.
  const query = useMemo(
    () => genreQuery(media, genreId, sort),
    [media, genreId, sort],
  );
  return (
    <SeerrTitleGrid
      name={params.name ?? ""}
      source={{
        kind: "genre",
        type: genreSliderType(media),
        id: genreId,
        params: query,
      }}
      chips={
        <SortChips
          sorts={GENRE_SORTS}
          selected={sort}
          label={(value) => t(SORT_LABEL[value])}
          onSelect={setSort}
        />
      }
      failedText={t("adafin.search.genre_failed")}
    />
  );
}
