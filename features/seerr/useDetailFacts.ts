import sortBy from "lodash/sortBy";
import uniqBy from "lodash/uniqBy";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { countryFlagEmoji } from "@/features/seerr/countryFlag";
import { ANIME_KEYWORD_ID } from "@/features/seerr/data";
import { formatSeerrDate, seerrLocaleTag } from "@/features/seerr/dates";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

interface Release {
  certification: string;
  iso_639_1?: string;
  note?: string;
  release_date: string;
  type: number;
}

/** Seerr's kinds of release, in the order they come. */
const RELEASE_TITLES: Record<number, string> = {
  3: "seerr.released_in_cinemas",
  4: "seerr.released_digitally",
  5: "seerr.released_on_disc",
};

interface FactRow {
  title: string;
  lines: { text: string }[];
}

const line = (text: string | undefined | null | false) =>
  text ? [{ text }] : [];

/** What else is known about a title, as names and values. */
export const useDetailFacts = (
  details: MovieDetails | TvDetails | undefined,
): FactRow[] => {
  const { seerrRegion: region, seerrLocale: locale } = useSeerr();
  const { t } = useTranslation();
  const tag = seerrLocaleTag(locale, region);

  const releases = useMemo(
    () =>
      (details as MovieDetails)?.releases?.results?.find(
        (r) => r.iso_3166_1 === region,
      )?.release_dates,
    [details],
  );

  // TMDB release types: 1 premiere, 2 limited, 3 theatrical, 4 digital,
  // 5 physical, 6 TV.
  const filteredReleases = useMemo(
    () =>
      uniqBy(
        releases?.filter((r: Release) => r.type > 2 && r.type < 6),
        "type",
      ),
    [releases],
  );

  const firstAirDate = useMemo(
    () => formatSeerrDate((details as TvDetails)?.firstAirDate, tag),
    [details, tag],
  );

  const nextAirDate = useMemo(() => {
    const firstAirDate = (details as TvDetails)?.firstAirDate;
    const nextAirDate = (details as TvDetails)?.nextEpisodeToAir?.airDate;
    if (nextAirDate && firstAirDate !== nextAirDate) {
      return formatSeerrDate(nextAirDate, tag);
    }
  }, [details, tag]);

  const streamingProviders = useMemo(
    () =>
      details?.watchProviders?.find(
        (provider) => provider.iso_3166_1 === region,
      )?.flatrate,
    [details],
  );

  const networks = useMemo(() => (details as TvDetails)?.networks, [details]);

  const spokenLanguage = useMemo(
    () =>
      details?.spokenLanguages.find(
        (lng) => lng.iso_639_1 === details.originalLanguage,
      )?.name,
    [details],
  );

  if (!details) return [];
  const named = (
    list: readonly { name?: string }[] | undefined,
  ): FactRow["lines"] =>
    uniqBy(list ?? [], "name").flatMap((entry) => line(entry.name));

  const rows: FactRow[] = [
    { title: t("seerr.status"), lines: line(details.status) },
    {
      title: t("seerr.original_title"),
      lines: line((details as TvDetails).originalName),
    },
    {
      title: t("seerr.series_type"),
      lines: line(
        details.keywords.some((keyword) => keyword.id === ANIME_KEYWORD_ID) &&
          "Anime",
      ),
    },
    ...sortBy(filteredReleases ?? [], "type").map((release: Release) => ({
      title: t(RELEASE_TITLES[release.type]),
      lines: line(formatSeerrDate(release.release_date, tag)),
    })),
    { title: t("seerr.first_air_date"), lines: line(firstAirDate) },
    { title: t("seerr.next_air_date"), lines: line(nextAirDate) },
    { title: t("seerr.original_language"), lines: line(spokenLanguage) },
    {
      title: t("seerr.production_country"),
      lines: (details.productionCountries ?? []).map((country) => ({
        text: [
          country.iso_3166_1 ? countryFlagEmoji(country.iso_3166_1) : null,
          country.name,
        ]
          .filter(Boolean)
          .join(" "),
      })),
    },
    { title: t("seerr.studios"), lines: named(details.productionCompanies) },
    { title: t("seerr.network"), lines: named(networks) },
    {
      title: t("seerr.currently_streaming_on"),
      lines: named(streamingProviders),
    },
  ].filter((row) => row.lines.length > 0);
  return rows;
};
