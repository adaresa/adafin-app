import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useIsFocused } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";
import { HeaderButton } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { MINI_PLAYER_GAP, MUSIC_GRID_MIN_CELL } from "@/constants/Music";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { DownloadQueueRow } from "@/design/components/DownloadQueueRow";
import { EmptyState } from "@/design/components/EmptyState";
import { EntranceScreen } from "@/design/components/Entrance";
import { GlassScene } from "@/design/components/GlassScene";
import { PosterCard } from "@/design/components/PosterCard";
import { SectionHeader } from "@/design/components/SectionHeader";
import { StorageSummary } from "@/design/components/StorageSummary";
import { HeaderDisc } from "@/design/components/TabHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { layout, radii, sizes } from "@/design/space";
import { useGridLayout } from "@/design/useGrid";
import { savedCoverUri } from "@/features/manhwa/downloads/downloads";
import { manhwaSessionAtom } from "@/features/manhwa/session/state";
import { MiniPlayerSpace } from "@/features/music/MiniPlayerSpace";
import { MusicTile } from "@/features/music/MusicTile";
import { musicCover } from "@/features/music/musicCover";
import { FLOATING_BAR_CLEARANCE } from "@/features/shell/floatingTabBarLayout";
import { WATCH_HREF } from "@/features/shell/routes";
import { useTabBarTop } from "@/features/shell/TabBarTop";
import {
  StatusBackdrop,
  TabRootHeader,
  useTabRootScroll,
} from "@/features/shell/TabRootHeader";
import { useActionSheet } from "@/hooks/useActionSheet";
import { useAppActive } from "@/hooks/useAppActive";
import useRouter from "@/hooks/useAppRouter";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";
import { apiAtom } from "@/utils/atoms/api";
import {
  getItemImageUrl,
  getRelatedPosterUrl,
} from "@/utils/jellyfin/image/getItemImageUrl";
import type { CardImage, CardModel } from "@/utils/media/cardModel";
import { storage } from "@/utils/mmkv";
import { type DownloadsHub, useDownloadsHub } from "./hub";
import {
  type HubJob,
  type QueueRow,
  queueRows,
  type StoredTitle,
} from "./model";
import {
  downloadingCaption,
  jobLabel,
  queueRowText,
  rateText,
  storageText,
  titleCard,
} from "./presentation";
import { downloadsTitleHref } from "./routes";
import { setHubSettings } from "./settings";
import { type JobRate, useDownloadRates } from "./useDownloadRates";

/** The floating tab bar (iOS's, and Android's `FloatingTabBar`) draws over the page. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : FLOATING_BAR_CLEARANCE;
/** On top of the header's own few points, so the storage card doesn't crowd the title. */
const STORAGE_GAP = 10;
/** Image widths: the queue's thumbnail, a grid poster, an album's cover. */
const WIDE_WIDTH = 104;
const POSTER_WIDTH = 130;
const COVER_WIDTH = 180;
/** Between rows of covers, as in the albums grid. */
const COVER_ROW_GAP = 20;

/** Downloaded artwork the video engine keeps in MMKV, keyed by item id. */
const localArtwork = (id?: string | null): string | undefined => {
  if (!id) return undefined;
  const base64 = storage.getString(id);
  return base64 ? `data:image/jpeg;base64,${base64}` : undefined;
};

type Images = {
  videoWide: (item: BaseItemDto | undefined) => string | undefined;
  /** A downloaded title's poster or cover. */
  title: (title: StoredTitle) => Pick<CardImage, "uri" | "headers">;
  chapter: (
    seriesId: string,
    coverUrl?: string,
  ) => Pick<CardImage, "uri" | "headers">;
};

/** Artwork for the hub's titles and jobs; Search's offline results too. */
export const useDownloadImages = (): Images => {
  const api = useAtomValue(apiAtom);
  const session = useAtomValue(manhwaSessionAtom);
  return useMemo(() => {
    const chapter: Images["chapter"] = (seriesId, coverUrl) => {
      const saved = savedCoverUri(seriesId);
      if (saved) return { uri: saved };
      return coverUrl
        ? { uri: coverUrl, headers: session?.imageHeaders(coverUrl) }
        : {};
    };
    // What the download kept comes first: it is there offline.
    const videoPoster = (title: StoredTitle) =>
      localArtwork(title.titleId) ??
      (title.item
        ? title.kind === "show"
          ? getRelatedPosterUrl(api, title.item, "seriesPrimary", {
              width: POSTER_WIDTH,
            })
          : getItemImageUrl(api, title.item, "poster", {
              width: POSTER_WIDTH,
            })
        : null) ??
      undefined;
    const cover = (title: StoredTitle) =>
      musicCover(api, title.item, COVER_WIDTH) ?? undefined;
    return {
      videoWide: (item) =>
        localArtwork(item?.Id) ??
        getItemImageUrl(api, item, "wide", {
          width: WIDE_WIDTH,
          preferEpisodeImage: true,
        }) ??
        undefined,
      title: (title) =>
        title.engine === "chapter"
          ? chapter(title.titleId)
          : {
              uri: title.engine === "song" ? cover(title) : videoPoster(title),
            },
      chapter,
    };
  }, [api, session]);
};

const jobCard = (job: HubJob, images: Images): CardModel => {
  const image =
    job.engine === "chapter"
      ? images.chapter(job.titleId, job.coverUrl)
      : { uri: images.videoWide(job.item) };
  const wide: CardImage = {
    ...image,
    aspect: 16 / 9,
    fit: job.engine === "chapter" ? "inset" : "fill",
  };
  const media =
    job.engine === "chapter"
      ? "manhwa"
      : job.kind === "movie"
        ? "movie"
        : "show";
  return {
    id: job.key,
    kind:
      job.engine === "chapter"
        ? "chapter"
        : job.kind === "movie"
          ? "movie"
          : "episode",
    mediaKind: media,
    mediaLabel: "",
    title: job.title,
    poster: { ...wide, aspect: 2 / 3, fit: "fill" },
    wide,
    badges: { newCount: 0, downloaded: false, finished: false },
    accessibilityLabel: job.title,
  };
};

/** The Downloads title, with its menu left of the account disc. */
function TopBar({ onMore }: { onMore: () => void }) {
  const { t } = useTranslation();
  return (
    <TabRootHeader
      title={t("adafin.shell.downloads")}
      actions={
        <HeaderDisc>
          <HeaderButton
            onPress={onMore}
            accessibilityRole='button'
            accessibilityLabel={t("adafin.hub.more")}
          >
            <HeaderIcon name='more' />
          </HeaderButton>
        </HeaderDisc>
      }
    />
  );
}

function CellularSwitch({ hub }: { hub: DownloadsHub }) {
  const { t } = useTranslation();
  const { allowCellular } = hub.settings;
  // iOS's switch ticks by itself; Android's is silent.
  const tick = useTideHaptic("select");
  return (
    <View style={styles.setting}>
      <TideText variant='rowTitle' style={styles.settingText}>
        {t("adafin.hub.cellular")}
      </TideText>
      <SettingSwitch
        value={allowCellular}
        onValueChange={(value) => {
          if (Platform.OS === "android") tick();
          setHubSettings({ allowCellular: value });
        }}
        accessibilityLabel={t("adafin.hub.cellular")}
      />
    </View>
  );
}

/**
 * Survives a grouped row's key changing as its downloads finish; per state,
 * so a series' running, queued and paused rows open on their own.
 */
const groupKey = (row: QueueRow) =>
  `${row.jobs[0].engine}:${row.jobs[0].titleId}:${row.jobs[0].state}`;

/** A grouped row's speed is its downloads' together. */
const rowRate = (
  row: QueueRow,
  rates: ReadonlyMap<string, JobRate>,
): JobRate | undefined => {
  if (row.jobs.length === 1) return rates.get(row.jobs[0].key);
  const speeds = row.jobs.flatMap((job) => {
    const rate = rates.get(job.key);
    return rate ? [rate.speed] : [];
  });
  return speeds.length > 0
    ? { speed: speeds.reduce((sum, speed) => sum + speed, 0) }
    : undefined;
};

function QueueRowView({
  row,
  hub,
  images,
  rate,
  onMenu,
  expanded,
  onToggle,
}: {
  row: QueueRow;
  hub: DownloadsHub;
  images: Images;
  rate?: JobRate;
  onMenu: (row: QueueRow) => void;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const text = queueRowText(t, row);
  const lead = row.jobs[0];
  // A tap holds or lets go; nothing is lost by it. Cancel is in the menu.
  const onPress = () => {
    if (lead.state === "paused") {
      void hub.resume(row.jobs);
      return;
    }
    for (const job of row.jobs) {
      if (job.state === "failed") void hub.retry(job);
      else void hub.pause(job);
    }
  };
  return (
    <DownloadQueueRow
      card={jobCard(lead, images)}
      detail={text.detail}
      meta={text.meta}
      metaTone={text.metaTone}
      rate={
        rate && lead.state === "downloading" ? rateText(t, rate) : undefined
      }
      download={{
        status: text.status,
        progress: text.progress,
        onPress,
        onLongPress: () => onMenu(row),
        hint: text.hint,
      }}
      group={
        row.jobs.length > 1
          ? {
              expanded,
              onToggle,
              showHint: t("adafin.hub.hint_show_group"),
              hideHint: t("adafin.hub.hint_hide_group"),
              items: row.jobs.map((job) => ({
                key: job.key,
                label: jobLabel(t, job),
                cancelLabel: t("adafin.downloads.cancel_download"),
                onCancel: () => void hub.cancel(job),
              })),
            }
          : undefined
      }
    />
  );
}

function SelectMark({ selected }: { selected: boolean }) {
  return (
    <View pointerEvents='none' style={styles.selectRing}>
      <View style={[styles.selectMark, selected && styles.selectMarkOn]}>
        {selected ? <TideIcon name='check' size={12} color={tide.bg} /> : null}
      </View>
    </View>
  );
}

/** Stays over the tab bar, and over the mini player while something plays, for as long as Edit is on. */
function RemoveBar({
  count,
  onRemove,
}: {
  count: number;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const tabBarTop = useTabBarTop();
  return (
    <View
      testID='remove-bar'
      pointerEvents='box-none'
      style={[styles.removeBar, { bottom: tabBarTop + MINI_PLAYER_GAP }]}
    >
      <View style={styles.removeButton}>
        <Button
          label={
            count > 0
              ? t("adafin.hub.remove_selected", { count })
              : t("adafin.downloads.remove")
          }
          variant='quiet'
          onPress={onRemove}
          disabled={count === 0}
        />
      </View>
      <MiniPlayerSpace />
    </View>
  );
}

export function DownloadsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { isConnected } = useNetworkStatus();
  const insets = useSafeAreaInsets();
  const { scrollY, onScroll } = useTabRootScroll();
  const { showActionSheetWithOptions } = useActionSheet();
  const hub = useDownloadsHub();
  const images = useDownloadImages();
  const grid = useGridLayout();
  const coverGrid = useGridLayout(layout.landscapeGap, MUSIC_GRID_MIN_CELL);
  const [editing, setEditing] = useState(false);
  const focused = useIsFocused();
  const appActive = useAppActive();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());

  const rows = useMemo(() => queueRows(hub.jobs), [hub.jobs]);
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const toggleGroup = (key: string) =>
    setExpandedGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const rates = useDownloadRates(hub.jobs);
  // Nothing here or on its way: the page says only that. Settings stay in the menu.
  const empty = rows.length === 0 && hub.titles.length === 0;
  const storageLines = storageText(t, hub.storage);
  const allPaused =
    hub.settings.paused ||
    (hub.jobs.length > 0 && hub.jobs.every((job) => job.state === "paused"));
  const failedCount = hub.jobs.filter((job) => job.state === "failed").length;

  const cards = useMemo(
    () =>
      hub.titles.map((title) => ({
        title,
        card: titleCard(t, title, { poster: images.title(title) }),
      })),
    [hub.titles, images, t],
  );
  const posters = cards.filter(({ title }) => title.engine !== "song");
  const albums = cards.filter(({ title }) => title.engine === "song");

  const openTitle = useCallback(
    (title: StoredTitle) => router.push(downloadsTitleHref(title)),
    [router],
  );

  const confirm = (message: string, onConfirm: () => void, detail?: string) =>
    Alert.alert(message, detail, [
      { text: t("adafin.downloads.cancel"), style: "cancel" },
      {
        text: t("adafin.downloads.remove"),
        style: "destructive",
        onPress: onConfirm,
      },
    ]);

  const removeTitles = async (titles: readonly StoredTitle[]) => {
    for (const title of titles) await hub.remove(title);
    toast.success(t("adafin.hub.removed", { count: titles.length }));
  };

  const confirmTitle = (title: StoredTitle, onConfirm: () => void) =>
    confirm(
      t("adafin.hub.remove_one_confirm", {
        title: title.title || t("adafin.hub.unnamed_songs"),
      }),
      onConfirm,
      title.title ? undefined : t("adafin.hub.unnamed_songs_hint"),
    );

  const removeFinished = async () => {
    const kept = await hub.removeFinished();
    if (kept > 0) toast.info(t("adafin.hub.finished_kept", { count: kept }));
    else toast.success(t("adafin.hub.removed_finished"));
  };

  const openRowMenu = (row: QueueRow) => {
    const lead = row.jobs[0];
    const options: { label: string; run: () => void; destructive?: boolean }[] =
      [];
    if (lead.state === "failed") {
      options.push({
        label: t("adafin.downloads.retry_download"),
        run: () => row.jobs.forEach((job) => void hub.retry(job)),
      });
    } else if (lead.state === "paused") {
      options.push({
        label: t("adafin.hub.resume"),
        run: () => void hub.resume(row.jobs),
      });
    } else {
      options.push({
        label: t("adafin.hub.pause"),
        run: () => row.jobs.forEach((job) => void hub.pause(job)),
      });
    }
    options.push({
      label: t("adafin.downloads.cancel_download"),
      destructive: true,
      run: () => row.jobs.forEach((job) => void hub.cancel(job)),
    });
    showActionSheetWithOptions(
      {
        title: queueRowText(t, row).detail
          ? `${lead.title} · ${queueRowText(t, row).detail}`
          : lead.title,
        options: [...options.map((o) => o.label), t("adafin.downloads.cancel")],
        destructiveButtonIndex: options.findIndex((o) => o.destructive),
        cancelButtonIndex: options.length,
      },
      (index) => {
        if (index !== undefined && index < options.length) options[index].run();
      },
    );
  };

  const openMore = () => {
    const anyFinished = hub.titles.some(
      (title) => title.finishedIds.length > 0,
    );
    const options: { label: string; run: () => void; destructive?: boolean }[] =
      [
        {
          label: t("adafin.shell.download_settings"),
          run: () => router.push("/download-settings"),
        },
      ];
    if (failedCount > 0) {
      options.push({
        label: t("adafin.downloads.retry_failed"),
        run: () => void hub.retryAll(),
      });
    }
    if (anyFinished) {
      options.push({
        label: t("adafin.hub.remove_finished"),
        destructive: true,
        run: () =>
          confirm(
            t("adafin.hub.remove_finished_confirm"),
            () => void removeFinished(),
          ),
      });
    }
    if (hub.titles.length > 0) {
      options.push({
        label: t("adafin.hub.remove_everything"),
        destructive: true,
        run: () =>
          confirm(
            t("adafin.hub.remove_everything_confirm"),
            () => void removeTitles(hub.titles),
          ),
      });
    }
    // A menu of one row would only be a tap in the way.
    if (options.length === 1) {
      options[0].run();
      return;
    }
    showActionSheetWithOptions(
      {
        options: [...options.map((o) => o.label), t("adafin.downloads.cancel")],
        destructiveButtonIndex: options
          .map((o, index) => (o.destructive ? index : -1))
          .filter((index) => index >= 0),
        cancelButtonIndex: options.length,
      },
      (index) => {
        if (index !== undefined && index < options.length) options[index].run();
      },
    );
  };

  const toggleEdit = () => {
    setEditing((value) => !value);
    setSelected(new Set());
  };

  const toggleSelected = (key: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const removeSelected = () => {
    const titles = hub.titles.filter((title) => selected.has(title.key));
    if (titles.length === 0) return;
    const removeThem = () => {
      void removeTitles(titles);
      setEditing(false);
      setSelected(new Set());
    };
    if (titles.length === 1) confirmTitle(titles[0], removeThem);
    else {
      confirm(
        t("adafin.hub.remove_many_confirm", { count: titles.length }),
        removeThem,
      );
    }
  };

  const selectedLabel = (title: StoredTitle) =>
    selected.has(title.key)
      ? t("adafin.hub.selected")
      : t("adafin.hub.not_selected");
  const pressTitle = (title: StoredTitle) => {
    const offerRemove = () =>
      confirmTitle(title, () => void removeTitles([title]));
    return {
      onPress: () => {
        if (editing) toggleSelected(title.key);
        // Songs without a name have no page: removing them is all there is.
        else if (title.engine === "song" && !title.item) offerRemove();
        else openTitle(title);
      },
      onLongPress: editing ? undefined : offerRemove,
    };
  };

  return (
    <OfflineModeProvider isOffline={true}>
      {/* No wash; the scene still gives Android's glass its blur target. */}
      <GlassScene
        style={styles.scene}
        backdrop={<View style={styles.canvas} />}
        sheen
      >
        <Animated.ScrollView
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentInsetAdjustmentBehavior='never'
          contentContainerStyle={{
            paddingBottom: insets.bottom + BOTTOM_CLEARANCE,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          }}
        >
          <TopBar onMore={openMore} />
          <EntranceScreen focused={focused}>
            {empty ? (
              <EmptyState
                title={t("adafin.hub.empty_title")}
                message={t("adafin.hub.empty_message")}
                // Offline there is nothing to find.
                action={
                  isConnected
                    ? {
                        label: t("adafin.hub.empty_action"),
                        onPress: () => router.push(WATCH_HREF),
                      }
                    : undefined
                }
                // A calm swell while someone is looking at it.
                drift={focused && appActive}
              />
            ) : (
              <View style={styles.storage}>
                <StorageSummary
                  used={storageLines.used}
                  lines={storageLines.lines}
                  fraction={hub.storage.fraction}
                  accessibilityLabel={storageLines.accessibilityLabel}
                >
                  <CellularSwitch hub={hub} />
                </StorageSummary>
              </View>
            )}
          </EntranceScreen>

          {rows.length > 0 ? (
            <>
              <SectionHeader
                title={t("adafin.hub.downloading")}
                count={String(hub.jobs.length)}
                caption={downloadingCaption(t, hub.jobs, rates.total)}
                actionLabel={
                  allPaused
                    ? t("adafin.downloads.resume_all")
                    : t("adafin.downloads.pause_all")
                }
                actionIcon={null}
                actionAccent
                onSeeAll={() =>
                  allPaused ? void hub.resumeAll() : hub.pauseAll()
                }
              />
              {rows.map((row) => (
                <QueueRowView
                  key={row.key}
                  row={row}
                  hub={hub}
                  images={images}
                  rate={rowRate(row, rates.rates)}
                  onMenu={openRowMenu}
                  expanded={expandedGroups.has(groupKey(row))}
                  onToggle={() => toggleGroup(groupKey(row))}
                />
              ))}
            </>
          ) : null}

          {cards.length > 0 ? (
            // Over everything on the phone, so its Edit is the whole page's.
            <SectionHeader
              title={t("adafin.hub.ready_offline")}
              actionLabel={
                editing ? t("adafin.hub.done") : t("adafin.hub.edit")
              }
              actionIcon={null}
              onSeeAll={toggleEdit}
            />
          ) : null}
          {posters.length > 0 ? (
            <View style={[styles.grid, { gap: grid.gap }]}>
              {posters.map(({ title, card }) => (
                <View key={card.id} style={{ width: grid.cellWidth }}>
                  <PosterCard
                    card={
                      editing
                        ? {
                            ...card,
                            accessibilityLabel: `${card.accessibilityLabel}, ${selectedLabel(title)}`,
                          }
                        : card
                    }
                    width={grid.cellWidth}
                    {...pressTitle(title)}
                  />
                  {editing ? (
                    <SelectMark selected={selected.has(title.key)} />
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}

          {albums.length > 0 ? (
            <>
              {posters.length > 0 ? (
                <TideText
                  variant='barTitle'
                  accessibilityRole='header'
                  style={styles.groupTitle}
                >
                  {t("music.title")}
                </TideText>
              ) : null}
              <View
                style={[
                  styles.grid,
                  { columnGap: coverGrid.gap, rowGap: COVER_ROW_GAP },
                ]}
              >
                {albums.map(({ title, card }) => (
                  <MusicTile
                    key={card.id}
                    kind={title.item?.AlbumId ? "album" : "track"}
                    width={coverGrid.cellWidth}
                    title={card.title}
                    detail={card.subtitle}
                    uri={card.poster.uri}
                    accessibilityLabel={
                      editing
                        ? `${card.accessibilityLabel}, ${selectedLabel(title)}`
                        : card.accessibilityLabel
                    }
                    overlay={
                      editing ? (
                        <SelectMark selected={selected.has(title.key)} />
                      ) : null
                    }
                    {...pressTitle(title)}
                  />
                ))}
              </View>
            </>
          ) : null}
          {editing ? <View style={styles.editSpace} /> : null}
          <MiniPlayerSpace />
        </Animated.ScrollView>
        <StatusBackdrop scrollY={scrollY} />
        {editing ? (
          <RemoveBar count={selected.size} onRemove={removeSelected} />
        ) : null}
      </GlassScene>
    </OfflineModeProvider>
  );
}

const styles = StyleSheet.create({
  scene: { backgroundColor: tide.bg },
  canvas: { flex: 1, backgroundColor: tide.bg },
  storage: { marginTop: STORAGE_GAP, marginHorizontal: layout.screenMargin },
  setting: { flexDirection: "row", alignItems: "center", gap: 12 },
  settingText: { flex: 1 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: layout.screenMargin,
  },
  groupTitle: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: layout.sectionGapAbove,
    paddingBottom: layout.sectionGapBelow,
  },
  // Dark around the light ring, so an empty mark shows on a pale cover too.
  selectRing: {
    position: "absolute",
    top: 5,
    left: 5,
    padding: 2,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  selectMark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: tide.text,
    alignItems: "center",
    justifyContent: "center",
  },
  selectMarkOn: {
    backgroundColor: tide.accentText,
    borderColor: tide.accentText,
  },
  removeBar: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingHorizontal: layout.screenMargin,
  },
  // The page's colour under the button, which is see-through while disabled.
  removeButton: { borderRadius: radii.capsule, backgroundColor: tide.bg },
  editSpace: { height: sizes.buttonHeight + 20 },
});
