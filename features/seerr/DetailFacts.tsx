import uniqBy from "lodash/uniqBy";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii } from "@/design/space";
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

/** In cinemas, to stream, on disc. */
const RELEASE_ICON: Record<number, TideIconName | undefined> = {
  3: "movie",
  4: "download",
  5: "album",
};

interface FactRow {
  title: string;
  lines: { text: string; icon?: TideIconName }[];
}

const line = (text: string | undefined | null | false) =>
  text ? [{ text }] : [];

/** What else is known about a title. */
const DetailFacts = ({ details }: { details?: MovieDetails | TvDetails }) => {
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

  const revenue = useMemo(
    () =>
      (details as MovieDetails)?.revenue?.toLocaleString?.(tag, {
        style: "currency",
        currency: "USD",
      }),
    [details, tag],
  );

  const budget = useMemo(
    () =>
      (details as MovieDetails)?.budget?.toLocaleString?.(tag, {
        style: "currency",
        currency: "USD",
      }),
    [details, tag],
  );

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

  if (!details) return null;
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
    {
      title: t("seerr.release_dates"),
      lines: (filteredReleases ?? []).flatMap((release: Release) => {
        const text = formatSeerrDate(release.release_date, tag);
        return text ? [{ text, icon: RELEASE_ICON[release.type] }] : [];
      }),
    },
    { title: t("seerr.first_air_date"), lines: line(firstAirDate) },
    { title: t("seerr.next_air_date"), lines: line(nextAirDate) },
    { title: t("seerr.revenue"), lines: line(revenue) },
    { title: t("seerr.budget"), lines: line(budget) },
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
  if (rows.length === 0) return null;

  return (
    <View>
      <SectionHeader title={t("seerr.details")} />
      <View style={styles.group}>
        {rows.map((row, index) => (
          <View key={row.title}>
            {index > 0 ? <View style={styles.separator} /> : null}
            <View style={styles.row} accessible>
              <TideText variant='bodySmall' color='text2' style={styles.title}>
                {row.title}
              </TideText>
              <View style={styles.lines}>
                {row.lines.map((entry) => (
                  <View key={entry.text} style={styles.line}>
                    {entry.icon ? (
                      <TideIcon
                        name={entry.icon}
                        size={14}
                        color={tide.text2}
                      />
                    ) : null}
                    <TideText variant='bodySmall' style={styles.value}>
                      {entry.text}
                    </TideText>
                  </View>
                ))}
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  group: {
    marginHorizontal: layout.screenMargin,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  separator: {
    height: hairline.width,
    marginLeft: 14,
    backgroundColor: hairline.color,
  },
  row: {
    flexDirection: "row",
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  title: { maxWidth: "45%" },
  lines: { flex: 1, alignItems: "flex-end", gap: 3 },
  line: { flexDirection: "row", alignItems: "center", gap: 7 },
  value: { flexShrink: 1, textAlign: "right" },
});

export default DetailFacts;
