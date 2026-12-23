import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { type Href } from "expo-router";
import { t } from "i18next";
import { useAtom, useAtomValue } from "jotai";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Platform,
  StyleSheet,
  View,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";
import { HEADER_ICON_SIZE } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { SheetModal } from "@/components/common/SheetModal";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { SheetHeader } from "@/design/components/SheetHeader";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { type HeldStatus, useHeldVideo } from "@/features/downloads/heldVideo";
import {
  defaultDownloadBitrate,
  downloadQualityAtom,
} from "@/features/downloads/quality";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import { DOWNLOADS_TAB_HREF } from "@/features/shell/routes";
import useRouter from "@/hooks/useAppRouter";
import useDefaultPlaySettings from "@/hooks/useDefaultPlaySettings";
import { useDownload } from "@/providers/DownloadProvider";
import { lacksMediaSource } from "@/providers/Downloads/downloadRequest";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { queueAtom } from "@/utils/atoms/queue";
import { type Settings, useSettings } from "@/utils/atoms/settings";
import { getDefaultPlaySettings } from "@/utils/jellyfin/getDefaultPlaySettings";
import { getDownloadStreamUrl } from "@/utils/jellyfin/media/getStreamUrl";
import { writeErrorLog, writeToLog } from "@/utils/log";
import { AudioTrackSelector } from "./AudioTrackSelector";
import { type Bitrate, BitrateSelector } from "./BitrateSelector";
import {
  SingleItemDownloadedIcon,
  SingleItemDownloadIcon,
} from "./common/DownloadIcons";
import { Loader } from "./Loader";
import { ListGroup } from "./list/ListGroup";
import { ListItem } from "./list/ListItem";
import { MediaSourceSelector } from "./MediaSourceSelector";
import ProgressCircle from "./ProgressCircle";
import { RoundButton } from "./RoundButton";
import { SubtitleTrackSelector } from "./SubtitleTrackSelector";

// Drawn under HEADER_ICON_SIZE: a stroked circle fills its box, so at an equal size it reads heavier.
// Keep the diameter whole: the stroke is tangent to the SVG edge, and a fractional size clips it.
const PROGRESS_RING_SCALE = 0.79;
const PROGRESS_RING_SIZE = Math.round(HEADER_ICON_SIZE * PROGRESS_RING_SCALE);
const PROGRESS_RING_WIDTH = 2.5;

export type SelectedOptions = {
  bitrate: Bitrate;
  mediaSource: MediaSourceInfo | undefined;
  audioIndex: number | undefined;
  subtitleIndex: number;
};

interface TrackPick {
  source: MediaSourceInfo;
  index: number;
}

interface TrackPicks {
  audio?: TrackPick;
  subtitle?: TrackPick;
}

// Stream indexes are per version, so each pick is matched again on the version it was made on;
// a version lacking the track falls back to its own default.
const tracksOnVersion = (
  item: BaseItemDto,
  version: MediaSourceInfo,
  settings: Settings | null,
  { audio, subtitle }: TrackPicks,
): { audioIndex?: number; subtitleIndex: number } => {
  const { audioIndex, subtitleIndex } = getDefaultPlaySettings(
    { ...item, MediaSources: [version] },
    settings,
    {
      indexes: { audioIndex: audio?.index, subtitleIndex: subtitle?.index },
      pickedOn: { audio: audio?.source, subtitle: subtitle?.source },
    },
  );
  return { audioIndex, subtitleIndex: subtitleIndex ?? SUBTITLES_OFF };
};

interface DownloadProps extends ViewProps {
  items: BaseItemDto[];
  MissingDownloadIconComponent: () => React.ReactElement;
  DownloadedIconComponent: () => React.ReactElement;
  title?: string;
  subtitle?: string;
  size?: "default" | "large";
  /** Draws a custom button (the detail template's download control) from the same state and press. */
  renderTrigger?: (trigger: DownloadItemsTrigger) => React.ReactNode;
}

export interface DownloadItemsTrigger {
  status: "none" | "queued" | "downloading" | "done" | HeldStatus;
  /** 0–1 while downloading. */
  progress: number;
  onPress: () => void;
  /** Opens the choices, for one item a tap would download at once. */
  onLongPress?: () => void;
}

export const DownloadItems: React.FC<DownloadProps> = ({
  items,
  MissingDownloadIconComponent,
  DownloadedIconComponent,
  title = "Download",
  subtitle = "",
  size = "default",
  renderTrigger,
  ...props
}) => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const [queue, _setQueue] = useAtom(queueAtom);
  const { settings } = useSettings();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [downloadUnwatchedOnly, setDownloadUnwatchedOnly] = useState(false);
  // From the tap until the engine lists it, which takes a few requests.
  const [starting, setStarting] = useState(false);

  const { processes, startBackgroundDownload, downloadedItems } = useDownload();
  const downloadedFiles = downloadedItems;

  const [selectedOptions, setSelectedOptions] = useState<
    SelectedOptions | undefined
  >(undefined);
  // A default is not a choice, so only a picked track follows a version change.
  const [picks, setPicks] = useState<TrackPicks>({});

  const userCanDownload = useMemo(
    () => user?.Policy?.EnableContentDownloading,
    [user],
  );

  const bottomSheetModalRef = useRef<BottomSheetModal>(null);

  const handlePresentModalPress = useCallback(() => {
    bottomSheetModalRef.current?.present();
  }, []);

  const handleSheetChanges = useCallback((_index: number) => {}, []);

  const closeModal = useCallback(() => {
    bottomSheetModalRef.current?.dismiss();
  }, []);

  const itemIds = useMemo(() => items.map((i) => i.Id), [items]);

  const itemsNotDownloaded = useMemo(
    () =>
      items.filter((i) => !downloadedFiles?.some((f) => f.item.Id === i.Id)),
    [items, downloadedFiles],
  );

  // The sheet's source and tracks are for the one item left to download, not always the first.
  const optionsItem =
    itemsNotDownloaded.length === 1 ? itemsNotDownloaded[0] : items[0];

  const {
    defaultAudioIndex,
    defaultBitrate: defaultPlaybackBitrate,
    defaultMediaSource,
    defaultSubtitleIndex,
  } = useDefaultPlaySettings(optionsItem, settings);
  const downloadQuality = useAtomValue(downloadQualityAtom);
  const defaultBitrate = defaultDownloadBitrate(
    defaultPlaybackBitrate,
    downloadQuality,
  );
  const defaultOptions = useMemo<SelectedOptions>(
    () => ({
      bitrate: defaultBitrate,
      mediaSource: defaultMediaSource ?? undefined,
      subtitleIndex: defaultSubtitleIndex ?? -1,
      audioIndex: defaultAudioIndex,
    }),
    [
      defaultAudioIndex,
      defaultBitrate,
      defaultSubtitleIndex,
      defaultMediaSource,
    ],
  );

  // Files listed after the sheet opened change the defaults: a quality picked for this item stays.
  const optionsItemId = optionsItem?.Id;
  const last = useRef({ itemId: optionsItemId, bitrate: defaultBitrate });
  useEffect(() => {
    const previous = last.current;
    last.current = { itemId: optionsItemId, bitrate: defaultOptions.bitrate };
    setSelectedOptions((selected) =>
      selected &&
      previous.itemId === optionsItemId &&
      selected.bitrate.key !== previous.bitrate.key
        ? { ...defaultOptions, bitrate: selected.bitrate }
        : defaultOptions,
    );
    setPicks({});
  }, [defaultOptions, optionsItemId]);

  const itemsToDownload = useMemo(() => {
    if (downloadUnwatchedOnly) {
      return itemsNotDownloaded.filter((item) => !item.UserData?.Played);
    }
    return itemsNotDownloaded;
  }, [itemsNotDownloaded, downloadUnwatchedOnly]);

  const allItemsDownloaded = useMemo(() => {
    if (items.length === 0) return false;
    return itemsNotDownloaded.length === 0;
  }, [items, itemsNotDownloaded]);
  const itemsProcesses = useMemo(
    () =>
      processes?.filter((p) => p?.item?.Id && itemIds.includes(p.item.Id)) ||
      [],
    [processes, itemIds],
  );

  const progress = useMemo(() => {
    if (itemIds.length === 1)
      return itemsProcesses.reduce((acc, p) => acc + (p.progress || 0), 0);
    return (
      ((itemIds.length -
        queue.filter((q) => itemIds.includes(q.item.Id)).length) /
        itemIds.length) *
      100
    );
  }, [queue, itemsProcesses, itemIds]);

  const itemsQueued = useMemo(() => {
    return (
      itemsNotDownloaded.length > 0 &&
      itemsNotDownloaded.every((p) => queue.some((q) => p.Id === q.item.Id))
    );
  }, [queue, itemsNotDownloaded]);

  const itemsInProgressOrQueued = useMemo(() => {
    const inProgress = itemsProcesses.length;
    const inQueue = queue.filter((q) => itemIds.includes(q.item.Id)).length;
    return inProgress + inQueue;
  }, [itemsProcesses, queue, itemIds]);

  // One the Downloads screen paused, or keeps for Wi-Fi or a retry: the engine
  // no longer lists it. A finished one is done whatever is left of it there.
  const held = useHeldVideo(itemIds.length === 1 ? itemIds[0] : undefined);
  const heldNow =
    itemsProcesses.length === 0 && !allItemsDownloaded ? held : undefined;

  // The tab, not upstream's own page: only the tab pauses, resumes and retries.
  const navigateToDownloads = () => router.navigate(DOWNLOADS_TAB_HREF);

  const onDownloadedPress = () => {
    const firstItem = items?.[0];
    if (firstItem.Type !== "Episode") {
      navigateToDownloads();
      return;
    }
    router.push({
      pathname: "/series/[id]",
      params: {
        id: firstItem.SeriesId!,
        seasonIndex: firstItem.ParentIndexNumber?.toString(),
        offline: "true",
      },
    } as Href);
  };

  const initiateDownload = useCallback(
    async (pressed: BaseItemDto[], picked?: SelectedOptions) => {
      if (!api || !user?.Id || pressed.some((p) => !p.Id)) {
        throw new Error(
          "DownloadItem ~ initiateDownload: No api or user or item",
        );
      }
      let items = pressed;
      let options = picked;
      const withDetails = async (item: BaseItemDto): Promise<BaseItemDto> => {
        try {
          const full = await getLibraryApi(api).getItem({
            itemId: item.Id!,
            userId: user.Id!,
          });
          return full.data || item;
        } catch (e) {
          console.warn(
            "[DownloadItem] failed to load the full item, falling back to original",
            e,
          );
          return item;
        }
      };
      // A show's page draws its episodes before their files are listed: ask for this one's.
      if (
        items.length === 1 &&
        lacksMediaSource(itemsNotDownloaded.length, options?.mediaSource)
      ) {
        const full = await withDetails(items[0]);
        const found = getDefaultPlaySettings(full, settings);
        items = [full];
        options = {
          bitrate: options?.bitrate ?? defaultBitrate,
          mediaSource: found.mediaSource ?? undefined,
          audioIndex: found.audioIndex,
          subtitleIndex: found.subtitleIndex ?? SUBTITLES_OFF,
        };
      }
      // Reachable by pressing download: the user is told and nothing is reported.
      if (lacksMediaSource(itemsNotDownloaded.length, options?.mediaSource)) {
        writeToLog("WARN", "Download turned down: item has no media source", {
          itemType: items[0]?.Type,
        });
        toast.error(t("home.downloads.toasts.no_media_source_to_download"));
        return;
      }
      const downloadDetailsPromises = items.map(async (item) => {
        // Page-level fetches may omit Chapters; the offline player needs them for its ticks and list.
        const itemForDownload = item.Chapters ? item : await withDetails(item);

        const { mediaSource, audioIndex, subtitleIndex } =
          itemsNotDownloaded.length > 1
            ? getDefaultPlaySettings(itemForDownload, settings!)
            : {
                mediaSource: options?.mediaSource,
                audioIndex: options?.audioIndex,
                subtitleIndex: options?.subtitleIndex,
              };

        // Awaited with Promise.all over a season: a throw would abort the batch.
        const downloadDetails = await getDownloadStreamUrl({
          api,
          item: itemForDownload,
          userId: user.Id!,
          mediaSourceId: mediaSource?.Id,
          audioStreamIndex: audioIndex ?? -1,
          subtitleStreamIndex: subtitleIndex ?? -1,
          maxStreamingBitrate: (options?.bitrate || defaultBitrate).value,
          audioMode: settings?.audioTranscodeMode,
        }).catch((error) => {
          writeErrorLog("Getting download stream URL failed", error);
          return null;
        });

        return {
          url: downloadDetails?.url,
          item: itemForDownload,
          mediaSource: downloadDetails?.mediaSource,
        };
      });

      const downloadDetails = await Promise.all(downloadDetailsPromises);
      for (const { url, item, mediaSource } of downloadDetails) {
        if (!url) {
          Alert.alert(
            t("home.downloads.something_went_wrong"),
            t("home.downloads.could_not_get_stream_url_from_jellyfin"),
          );
          continue;
        }
        if (!mediaSource) {
          console.error(`Could not get download URL for ${item.Name}`);
          toast.error(
            t("home.downloads.toasts.could_not_get_download_url_for_item", {
              itemName: item.Name,
            }),
          );
          continue;
        }
        const downloadAudioIndex =
          itemsNotDownloaded.length > 1
            ? getDefaultPlaySettings(item, settings!).audioIndex
            : options?.audioIndex;
        const downloadSubtitleIndex =
          itemsNotDownloaded.length > 1
            ? getDefaultPlaySettings(item, settings!).subtitleIndex
            : options?.subtitleIndex;

        try {
          await startBackgroundDownload(
            url,
            item,
            mediaSource,
            options?.bitrate || defaultBitrate,
            downloadAudioIndex,
            downloadSubtitleIndex,
          );
        } catch {
          // The engine told the user and logged it; the rest of a season still
          // downloads.
        }
      }
    },
    [
      api,
      user?.Id,
      itemsNotDownloaded,
      settings,
      defaultBitrate,
      startBackgroundDownload,
    ],
  );

  const mayDownload = useCallback(() => {
    if (userCanDownload === true) return true;
    toast.error(
      t("home.downloads.toasts.you_are_not_allowed_to_download_files"),
    );
    return false;
  }, [userCanDownload]);

  const acceptDownloadOptions = useCallback(async () => {
    if (!mayDownload()) return;
    if (itemsToDownload.some((i) => !i.Id)) {
      throw new Error("No item id");
    }

    closeModal();

    // Wait for modal dismiss animation to complete
    setTimeout(() => {
      initiateDownload(itemsToDownload, selectedOptions);
    }, 300);
  }, [
    closeModal,
    initiateDownload,
    itemsToDownload,
    mayDownload,
    selectedOptions,
  ]);

  // The defaults, not what the sheet was last left on.
  const downloadNow = async () => {
    if (!mayDownload()) return;
    setStarting(true);
    try {
      await initiateDownload(itemsNotDownloaded, defaultOptions);
    } finally {
      setStarting(false);
    }
  };

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
  );

  const renderButtonContent = () => {
    // One item: progress while it's processed. A season or series: only with 2+ items in progress or queued.
    const shouldShowProgress =
      itemIds.length === 1
        ? itemsProcesses.length > 0
        : itemsInProgressOrQueued > 1;

    if (processes.length > 0 && shouldShowProgress) {
      return progress === 0 ? (
        <Loader />
      ) : (
        <ProgressCircle
          size={PROGRESS_RING_SIZE}
          fill={progress}
          width={PROGRESS_RING_WIDTH}
          tintColor={tide.accentText}
          backgroundColor='white'
        />
      );
    }

    if (starting || itemsQueued || (heldNow && heldNow !== "failed")) {
      return <HeaderIcon name='queued' />;
    }

    if (allItemsDownloaded) {
      return <DownloadedIconComponent />;
    }

    return <MissingDownloadIconComponent />;
  };

  const onButtonPress = () => {
    if (processes && itemsProcesses.length > 0) {
      navigateToDownloads();
    } else if (starting || itemsQueued || (heldNow && heldNow !== "failed")) {
      // A failed one opens the sheet instead: another quality may work.
      navigateToDownloads();
    } else if (allItemsDownloaded) {
      onDownloadedPress();
    } else if (items.length === 1 && heldNow !== "failed") {
      void downloadNow();
    } else {
      handlePresentModalPress();
    }
  };

  // The same states renderButtonContent draws.
  const triggerStatus = (): DownloadItemsTrigger["status"] => {
    const shouldShowProgress =
      itemIds.length === 1
        ? itemsProcesses.length > 0
        : itemsInProgressOrQueued > 1;
    if (processes.length > 0 && shouldShowProgress) return "downloading";
    if (starting || itemsQueued) return "queued";
    if (allItemsDownloaded) return "done";
    return heldNow ?? "none";
  };

  const status = triggerStatus();
  const onButtonLongPress =
    items.length === 1 && status === "none"
      ? handlePresentModalPress
      : undefined;

  const trackSource =
    itemsNotDownloaded.length === 1 ? selectedOptions?.mediaSource : undefined;
  // The selector draws nothing without any, and its row would leave a divider.
  const hasSubtitles = trackSource?.MediaStreams?.some(
    (stream) => stream.Type === "Subtitle",
  );

  return (
    <View {...props}>
      {renderTrigger ? (
        renderTrigger({
          status,
          progress: Math.min(1, Math.max(0, progress / 100)),
          onPress: onButtonPress,
          onLongPress: onButtonLongPress,
        })
      ) : (
        <RoundButton
          size={size}
          onPress={onButtonPress}
          onLongPress={onButtonLongPress}
        >
          {renderButtonContent()}
        </RoundButton>
      )}
      <SheetModal
        ref={bottomSheetModalRef}
        enableDynamicSizing
        handleIndicatorStyle={styles.handle}
        backgroundStyle={styles.sheet}
        onChange={handleSheetChanges}
        backdropComponent={renderBackdrop}
        enablePanDownToClose
        enableDismissOnClose
        android_keyboardInputMode='adjustResize'
        keyboardBehavior='interactive'
        keyboardBlurBehavior='restore'
      >
        <BottomSheetView>
          <SheetHeader title={title} onClose={closeModal} />
          <View style={[styles.content, { paddingBottom: insets.bottom + 16 }]}>
            <TideText variant='bodySmall' color='text2'>
              {subtitle ||
                t("adafin.detail.episodes_count", {
                  count: itemsToDownload.length,
                })}
            </TideText>
            <ListGroup>
              <BitrateSelector
                onChange={(val) =>
                  setSelectedOptions(
                    (prev) => prev && { ...prev, bitrate: val },
                  )
                }
                selected={selectedOptions?.bitrate}
              />
              {itemsNotDownloaded.length > 1 ? (
                <ListItem
                  title={t("item_card.download.download_unwatched_only")}
                >
                  <SettingSwitch
                    accessibilityLabel={t(
                      "item_card.download.download_unwatched_only",
                    )}
                    onValueChange={setDownloadUnwatchedOnly}
                    value={downloadUnwatchedOnly}
                  />
                </ListItem>
              ) : null}
              {/* With one version there is nothing to choose. */}
              {trackSource && (optionsItem?.MediaSources?.length ?? 0) > 1 ? (
                <MediaSourceSelector
                  item={optionsItem}
                  onChange={(val) =>
                    setSelectedOptions((prev) => {
                      if (!prev) return prev;
                      return {
                        ...prev,
                        mediaSource: val,
                        ...tracksOnVersion(optionsItem, val, settings, picks),
                      };
                    })
                  }
                  selected={selectedOptions?.mediaSource}
                />
              ) : null}
              {trackSource ? (
                <AudioTrackSelector
                  source={trackSource}
                  onChange={(val) => {
                    setSelectedOptions(
                      (prev) =>
                        prev && {
                          ...prev,
                          audioIndex: val,
                        },
                    );
                    setPicks((prev) => ({
                      ...prev,
                      audio: { source: trackSource, index: val },
                    }));
                  }}
                  selected={selectedOptions?.audioIndex}
                />
              ) : null}
              {hasSubtitles && trackSource ? (
                <SubtitleTrackSelector
                  source={trackSource}
                  onChange={(val) => {
                    setSelectedOptions(
                      (prev) =>
                        prev && {
                          ...prev,
                          subtitleIndex: val,
                        },
                    );
                    setPicks((prev) => ({
                      ...prev,
                      subtitle: { source: trackSource, index: val },
                    }));
                  }}
                  selected={selectedOptions?.subtitleIndex}
                />
              ) : null}
            </ListGroup>
            <Button
              label={t("item_card.download.download_button")}
              onPress={acceptDownloadOptions}
            />
          </View>
        </BottomSheetView>
      </SheetModal>
    </View>
  );
};

export const DownloadSingleItem: React.FC<{
  size?: "default" | "large";
  item: BaseItemDto;
  renderTrigger?: DownloadProps["renderTrigger"];
}> = ({ item, size = "default", renderTrigger }) => {
  if (Platform.isTV) return;

  return (
    <DownloadItems
      size={size}
      renderTrigger={renderTrigger}
      title={
        item.Type === "Episode"
          ? t("item_card.download.download_episode")
          : t("item_card.download.download_movie")
      }
      subtitle={item.Name!}
      items={[item]}
      MissingDownloadIconComponent={SingleItemDownloadIcon}
      DownloadedIconComponent={SingleItemDownloadedIcon}
    />
  );
};

const styles = StyleSheet.create({
  handle: { backgroundColor: tide.text3 },
  sheet: { backgroundColor: tide.sheet },
  content: { gap: 20, paddingHorizontal: layout.screenMargin },
});
