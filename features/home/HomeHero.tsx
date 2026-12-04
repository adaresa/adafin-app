import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
import { memo, type ReactNode, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { MANHWA_DOWNLOAD_NEXT_COUNT } from "@/constants/Manhwa";
import { tide } from "@/design/colors";
import { AdafinMark } from "@/design/components/AdafinMark";
import { FeaturedHero } from "@/design/components/FeaturedHero";
import { layout } from "@/design/space";
import { chapterStatus, fetchChapters } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { unreadChapters } from "@/features/manhwa/downloads/selection";
import { useDownloadActions } from "@/features/manhwa/downloads/useDownloadActions";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { AccountButton } from "@/features/shell/AccountButton";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";
import { useFavorite } from "@/hooks/useFavorite";
import type { HeroModel, HomeAction } from "./cards";

const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

/**
 * What sits top right over the artwork, as on every tab root: Cast and
 * SyncPlay while they are in use, then the account sheet's avatar.
 */
function HomeTopActions() {
  return (
    <HeaderButtonGroup>
      {Chromecast ? <Chromecast.Chromecast /> : null}
      <SyncPlayButton />
      <AccountButton />
    </HeaderButtonGroup>
  );
}

/**
 * Home's top without a hero (loading, nothing to feature, offline): the mark
 * and the actions in the same places, so nothing jumps when the hero comes.
 */
export function HomeTopBar({ children }: { children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
      <AdafinMark size={30} color={tide.text} accessibilityLabel='Adafin' />
      {children ?? <HomeTopActions />}
    </View>
  );
}

/** The follow button of a show or a film: favourite, as the detail page has it. */
function FollowButton({
  target,
  page,
}: {
  target: BaseItemDto;
  page: (secondary: HeroSecondary) => ReactNode;
}) {
  const { t } = useTranslation();
  const { isFavorite, toggleFavorite } = useFavorite(target);
  return page({
    icon: isFavorite ? "check" : "add",
    accessibilityLabel: isFavorite
      ? t("adafin.home.remove_favorite")
      : t("adafin.home.add_favorite"),
    onPress: toggleFavorite,
  });
}

type HeroSecondary = NonNullable<
  Parameters<typeof FeaturedHero>[0]["secondaryAction"]
>;

/** Downloads a series' new chapters, or its next unread ones. */
const useDownloadChapters = () => {
  const queryClient = useQueryClient();
  const { session, feature, server, userId, ready } = useManhwaContext();
  const { downloadMany } = useDownloadActions();
  return useCallback(
    async (model: HeroModel) => {
      if (model.entry.source !== "manhwa" || !ready) return;
      const { series } = model.entry;
      const chapters = await queryClient.fetchQuery({
        queryKey: manhwaQueryKeys.chapters(server, userId, series.id),
        queryFn: ({ signal }) =>
          fetchChapters(
            (url) => session!.requestJson(url, { signal }),
            feature!.komgaUrl,
            series.id,
          ),
      });
      const fresh = chapters.filter(
        (chapter) => chapterStatus(chapter, series.newChapters) === "new",
      );
      const todo =
        fresh.length > 0
          ? fresh
          : unreadChapters(
              chapters,
              (chapter) =>
                chapterStatus(chapter, series.newChapters) === "read",
              { limit: MANHWA_DOWNLOAD_NEXT_COUNT },
            );
      await downloadMany(
        { id: series.id, title: series.title, coverUrl: series.coverUrl },
        todo,
      );
    },
    [queryClient, session, feature, server, userId, ready, downloadMany],
  );
};

export interface HomeHeroProps {
  pages: HeroModel[];
  /** Shows marked favourite, for the follow button of a new episode. */
  favoriteSeriesIds: ReadonlySet<string>;
  onAction: (action: HomeAction) => void;
  /** Top right instead of Cast, SyncPlay and the avatar (Read's hero). */
  trailing?: ReactNode;
  /** The tab's title instead of the Adafin mark (Read's hero). */
  heading?: string;
}

/**
 * The featured hero at the top of Home (design brief §2, Direction B's
 * header in Tide's type): a few titles to swipe through, each with its one
 * action and a follow or download button. It never moves by itself, so
 * there is nothing for Reduce Motion to stop.
 */
export const HomeHero = memo(function HomeHero({
  pages,
  favoriteSeriesIds,
  onAction,
  trailing,
  heading,
}: HomeHeroProps) {
  const { t } = useTranslation();
  const { width: windowWidth } = useWindowDimensions();
  const downloadChapters = useDownloadChapters();

  const renderPage = useCallback(
    ({ item: model, index: at }: { item: HeroModel; index: number }) => {
      const hero = (secondaryAction?: HeroSecondary) => (
        <View style={{ width: windowWidth }}>
          <FeaturedHero
            image={model.image}
            eyebrow={model.eyebrow}
            title={model.title}
            kind={model.kind}
            meta={model.meta}
            action={{
              label: model.action.label,
              icon: model.action.icon,
              onPress: () => onAction(model.action.run),
            }}
            secondaryAction={secondaryAction}
            onPress={
              model.open
                ? () => onAction({ kind: "open", href: model.open! })
                : undefined
            }
            trailing={trailing ?? <HomeTopActions />}
            heading={heading}
            // Each page draws its own dots: they travel with the swipe.
            pages={{ count: pages.length, index: at }}
          />
        </View>
      );
      const { entry } = model;
      if (entry.source === "manhwa") {
        return hero({
          icon: "download",
          accessibilityLabel:
            entry.series.newChapters.length > 0
              ? t("adafin.home.download_new_chapters")
              : t("adafin.home.download_next_chapters"),
          onPress: () => void downloadChapters(model),
        });
      }
      const { item } = entry;
      const seriesId =
        item.Type === "Series" ? item.Id : (item.SeriesId ?? undefined);
      const target: BaseItemDto | undefined =
        item.Type === "Movie"
          ? item
          : seriesId
            ? {
                Id: seriesId,
                Type: "Series",
                UserData: {
                  IsFavorite: favoriteSeriesIds.has(seriesId),
                  Key: seriesId,
                  ItemId: seriesId,
                },
              }
            : undefined;
      return target ? <FollowButton target={target} page={hero} /> : hero();
    },
    [
      windowWidth,
      pages.length,
      onAction,
      favoriteSeriesIds,
      downloadChapters,
      t,
      trailing,
      heading,
    ],
  );

  const keys = useMemo(() => pages.map((page) => page.key).join("|"), [pages]);

  return (
    <FlatList
      // A new set of pages starts at the first one.
      key={keys}
      data={pages}
      keyExtractor={(page) => page.key}
      renderItem={renderPage}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      getItemLayout={(_, at) => ({
        length: windowWidth,
        offset: windowWidth * at,
        index: at,
      })}
      initialNumToRender={1}
      windowSize={3}
      accessibilityLabel={t("adafin.home.featured")}
    />
  );
});

const styles = StyleSheet.create({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 6,
  },
});
