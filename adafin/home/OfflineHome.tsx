import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { Button } from "@/adafin/design/components/Button";
import { OfflineState } from "@/adafin/design/components/EmptyState";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { layout } from "@/adafin/design/space";
import type { LibrarySeries } from "@/adafin/manhwa/api/library";
import { seriesDownloads } from "@/adafin/manhwa/downloads/downloadIndex";
import { offlineSeries } from "@/adafin/manhwa/downloads/downloads";
import { useDownloadRecords } from "@/adafin/manhwa/downloads/useDownloads";
import type { CardModel } from "@/adafin/media/cardModel";
import { fromJellyfin } from "@/adafin/media/fromJellyfin";
import { fromManhwaSeries } from "@/adafin/media/fromManhwa";
import { DOWNLOADS_TAB_HREF } from "@/adafin/shell/routes";
import { useDownload } from "@/providers/DownloadProvider";
import type { HomeCardContext } from "./cards";
import { parseTime } from "./feed";
import { HomeTopBar } from "./HomeHero";
import { HomeRow } from "./HomeRow";
import { useHomeActions } from "./useHomeActions";

/**
 * Home with no connection (design brief §2.1: offline, Downloads is the
 * whole app): what is on this device, playable and readable from here, and
 * the way to Downloads. Nothing downloaded: the offline state and the same
 * way. A launch with no connection opens Downloads itself (M8); this is Home
 * when the connection goes later.
 */
export function OfflineHome({
  context,
  refreshing,
  onRefresh,
  bottomInset,
}: {
  context: HomeCardContext;
  refreshing: boolean;
  onRefresh: () => void;
  bottomInset: number;
}) {
  const { t } = useTranslation();
  const { downloadedItems } = useDownload();
  const records = useDownloadRecords();
  const { play, open } = useHomeActions();

  const videos = useMemo(() => {
    const items = downloadedItems
      .map((downloaded) => downloaded.item)
      .filter((item) => item.Id)
      .sort(
        (a, b) =>
          (parseTime(b.UserData?.LastPlayedDate) ?? 0) -
          (parseTime(a.UserData?.LastPlayedDate) ?? 0),
      );
    return items
      .map((item) =>
        fromJellyfin(item, {
          api: context.api,
          t: context.t,
          downloaded: true,
        }),
      )
      .filter((card): card is CardModel => card !== undefined);
  }, [downloadedItems, context.api, context.t]);
  const byId = useMemo(
    () =>
      new Map(
        downloadedItems.map((downloaded) => [
          downloaded.item.Id ?? "",
          downloaded.item,
        ]),
      ),
    [downloadedItems],
  );

  const chapters = useMemo(
    () =>
      seriesDownloads(records)
        .filter((entry) => entry.downloaded > 0)
        .map((entry) => offlineSeries(records, entry.seriesId))
        .filter((series): series is LibrarySeries => series !== undefined)
        .map((series) =>
          fromManhwaSeries(series, { t: context.t, downloaded: true }),
        ),
    [records, context.t],
  );

  const openDownloads = () => open(DOWNLOADS_TAB_HREF);
  const nothing = videos.length === 0 && chapters.length === 0;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='never'
      contentContainerStyle={[
        styles.content,
        { paddingBottom: bottomInset },
        nothing && styles.grow,
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          tintColor={tide.text}
          colors={[tide.text]}
        />
      }
    >
      <HomeTopBar />
      {nothing ? (
        <OfflineState onOpenDownloads={openDownloads} />
      ) : (
        <>
          <View style={styles.banner} accessible accessibilityRole='text'>
            <TideIcon name='offline' size={16} color={tide.text2} />
            <TideText variant='bodySmall' color='text2' style={styles.flex}>
              {t("adafin.design.offline_message")}
            </TideText>
          </View>
          <HomeRow
            title={t("adafin.home.downloaded_videos")}
            cards={videos}
            shape='continue'
            first
            onPress={(card) => {
              const item = byId.get(card.id);
              if (item) play(item, true);
            }}
          />
          <HomeRow
            title={t("adafin.home.downloaded_chapters")}
            cards={chapters}
            shape='poster'
            first={videos.length === 0}
          />
          <View style={styles.action}>
            <Button
              label={t("adafin.design.open_downloads")}
              variant='secondary'
              onPress={openDownloads}
              style={styles.button}
            />
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { backgroundColor: tide.bg },
  grow: { flexGrow: 1 },
  flex: { flex: 1 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: layout.screenMargin,
    marginTop: 12,
  },
  action: { paddingTop: layout.sectionGapAbove },
  button: { alignSelf: "center" },
});
