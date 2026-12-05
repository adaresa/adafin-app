import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useQueryClient } from "@tanstack/react-query";
import { memo, type ReactNode, useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Platform, useWindowDimensions, View } from "react-native";
import { MANHWA_DOWNLOAD_NEXT_COUNT } from "@/constants/Manhwa";
import { FeaturedHero } from "@/design/components/FeaturedHero";
import { HeaderDisc } from "@/design/components/TabHeader";
import { chapterStatus } from "@/features/manhwa/api/chapters";
import { manhwaQueryKeys } from "@/features/manhwa/api/queryKeys";
import { unreadChapters } from "@/features/manhwa/downloads/selection";
import { useDownloadActions } from "@/features/manhwa/downloads/useDownloadActions";
import { useManhwaContext } from "@/features/manhwa/library/queries";
import { TabRootHeader } from "@/features/shell/TabRootHeader";
import { SyncPlayButton } from "@/features/syncplay/SyncPlayButton";
import { useFavorite } from "@/hooks/useFavorite";
import type { HeroModel, HomeAction } from "./cards";
import { useHeroAutoAdvance } from "./useHeroAutoAdvance";

const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

// Cast and SyncPlay (while it is on) left of the account disc.
function HomeActions() {
  return (
    <>
      {Chromecast ? (
        <HeaderDisc>
          <Chromecast.Chromecast />
        </HeaderDisc>
      ) : null}
      <SyncPlayButton disc />
    </>
  );
}

/** Home's top: the Adafin mark where other tabs have their title. */
export function HomeHeader({ overArtwork }: { overArtwork?: boolean }) {
  return <TabRootHeader actions={<HomeActions />} overArtwork={overArtwork} />;
}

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

const useDownloadChapters = () => {
  const queryClient = useQueryClient();
  const { session, source, server, userId, ready } = useManhwaContext();
  const { downloadMany } = useDownloadActions();
  return useCallback(
    async (model: HeroModel) => {
      if (model.entry.source !== "manhwa" || !ready) return;
      const { series } = model.entry;
      const chapters = await queryClient.fetchQuery({
        queryKey: manhwaQueryKeys.chapters(server, userId, series.id),
        queryFn: ({ signal }) =>
          source!.fetchChapters(session!, series.id, signal),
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
    [queryClient, session, source, server, userId, ready, downloadMany],
  );
};

export interface HomeHeroProps {
  pages: HeroModel[];
  favoriteSeriesIds: ReadonlySet<string>;
  onAction: (action: HomeAction) => void;
  /** The tab's header over the artwork; Home's by default. */
  header?: ReactNode;
}

export const HomeHero = memo(function HomeHero({
  pages,
  favoriteSeriesIds,
  onAction,
  header,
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
            header={header ?? <HomeHeader overArtwork />}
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
      header,
    ],
  );

  const keys = useMemo(() => pages.map((page) => page.key).join("|"), [pages]);
  const listRef = useRef<FlatList<HeroModel>>(null);
  const scrollTo = useCallback(
    (index: number) =>
      listRef.current?.scrollToIndex({ index, animated: true }),
    [],
  );
  const { handlers } = useHeroAutoAdvance({
    count: pages.length,
    pageWidth: windowWidth,
    scrollTo,
    resetKey: keys,
  });

  return (
    <FlatList
      ref={listRef}
      // A new set of pages starts at the first one.
      key={keys}
      data={pages}
      {...handlers}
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
      // Every page stays drawn, so the wrap from the last to the first slides
      // past artwork rather than blank pages. There are four at most.
      windowSize={Math.max(3, pages.length * 2 - 1)}
      accessibilityLabel={t("adafin.home.featured")}
    />
  );
});
