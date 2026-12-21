import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { DISCOVER_ROWS, today } from "./discoverRows";
import type { SeerrTitle } from "./model";
import { DISCOVER_TITLES } from "./resultRows";
import { SeerrBrowse } from "./SeerrBrowse";
import { SeerrTitleGrid } from "./SeerrTitleGrid";

/** All of one Discover row: Trending, or popular and upcoming films or shows. */
export function DiscoverRowScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ row: string; media?: string }>();
  const row =
    DISCOVER_ROWS.find((entry) => entry.key === params.row) ?? DISCOVER_ROWS[0];
  // The day the page was opened: a new one mid-scroll would start it over.
  const [day] = useState(today);
  const { media } = params;
  const keep = useCallback(
    (title: SeerrTitle) => !media || title.mediaType === media,
    [media],
  );
  const name = DISCOVER_TITLES[row.key](t);
  // Popular is every film or show: it takes the orders and filters.
  if (row.media && !row.params)
    return <SeerrBrowse name={name} media={row.media} scope={{}} />;
  return (
    <SeerrTitleGrid
      name={name}
      source={{
        kind: "discover",
        id: row.key,
        endpoint: row.endpoint,
        params: row.params?.(day) ?? {},
      }}
      keep={keep}
      keepOne={Boolean(media)}
      failedText={t("adafin.search.titles_failed")}
    />
  );
}
