import { Feather, Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform, TouchableOpacity, View } from "react-native";
import Animated from "react-native-reanimated";
import { SheetScrollView } from "@/components/common/SheetContent";
import { AUTO_BITRATE_VALUE } from "@/constants/Bitrate";
import {
  RECEIVER_LOAD_TIMEOUT_MS,
  RECEIVER_UNCAPPED_BITRATE,
} from "@/constants/Cast";
import {
  castToJellyfinReceiver,
  currentReceiverName,
  receiverNameFor,
} from "@/features/casting/jellyfinReceiver";
import { castNotStartedMessage } from "@/features/casting/receiverLoadErrorMessage";
import { autoBitrateOn } from "@/features/casting/remoteQuality";
import type { PlayRequest } from "@/features/player/playRequest";
import { useActionSheet } from "@/hooks/useActionSheet";
import { useHaptic } from "@/hooks/useHaptic";
import type { ThemeColors } from "@/hooks/useImageColorsReturn";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import {
  PlayServicesState,
  playServicesState,
  showExpandedControls,
  showPlayServicesErrorDialog,
  useCastClient,
  useCastDevice,
  useCastMediaStatus,
} from "@/modules/mpv-player/src/cast";
import { getDownloadedItemById } from "@/providers/Downloads/database";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { useSettings } from "@/utils/atoms/settings";
import {
  AUTO_BITRATE,
  liveTvBitrateRequest,
  toBitrateRequest,
} from "@/utils/bitrate";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import { getDefaultPlaySettings } from "@/utils/jellyfin/getDefaultPlaySettings";
import { resolveMaxStreamingBitrate } from "@/utils/jellyfin/maxStreamingBitrate";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";
import { writeErrorLog } from "@/utils/log";
import { formatDuration, runtimeTicksToMinutes } from "@/utils/time";
import { Button } from "./Button";
import { Text } from "./common/Text";
import type { SelectedOptions } from "./ItemContent";
import { usePlayButtonAnimation } from "./usePlayButtonAnimation";

interface Props extends React.ComponentProps<typeof TouchableOpacity> {
  item: BaseItemDto;
  selectedOptions: SelectedOptions;
  colors?: ThemeColors;
}

/**
 * Chromecast or this device, shared with Home's Continue and hero. With no
 * receiver it plays on the device; no quality casts at the settings' default.
 */
export const useCastOrDevicePlay = () => {
  const { showActionSheetWithOptions } = useActionSheet();
  const client = useCastClient();
  const castDevice = useCastDevice();
  const mediaStatus = useCastMediaStatus();
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  const playMedia = usePlayMedia();

  return useCallback(
    async ({
      item,
      playRequest,
      positionTicks,
    }: {
      item: BaseItemDto;
      playRequest: PlayRequest;
      positionTicks: number;
    }) => {
      const bitrateValue =
        playRequest.bitrateValue ??
        toBitrateRequest(settings?.defaultBitrate ?? AUTO_BITRATE);

      if (!client) {
        await playMedia(playRequest, { item });
        return;
      }

      const options = ["Chromecast", "Device", "Cancel"];
      const cancelButtonIndex = 2;
      showActionSheetWithOptions(
        {
          options,
          cancelButtonIndex,
        },
        async (selectedIndex: number | undefined) => {
          if (!api) return;
          const currentTitle = mediaStatus?.mediaInfo?.metadata?.title;
          const isOpeningCurrentlyPlayingMedia =
            currentTitle && currentTitle === item?.Name;

          switch (selectedIndex) {
            case 0:
              await Promise.resolve(playServicesState()).then(async (state) => {
                if (state && state !== PlayServicesState.SUCCESS) {
                  showPlayServicesErrorDialog(state);
                } else {
                  if (!api) {
                    console.warn("API not available for Chromecast streaming");
                    Alert.alert(
                      t("player.client_error"),
                      t("player.missing_parameters"),
                    );
                    return;
                  }
                  if (!user?.Id) {
                    console.warn(
                      "User not authenticated for Chromecast streaming",
                    );
                    Alert.alert(
                      t("player.client_error"),
                      t("player.missing_parameters"),
                    );
                    return;
                  }
                  if (!item?.Id) {
                    console.warn("Item not available for Chromecast streaming");
                    Alert.alert(
                      t("player.client_error"),
                      t("player.missing_parameters"),
                    );
                    return;
                  }

                  // The Jellyfin receiver runs PlaybackInfo itself, which opens a real
                  // session; it gets the item and the chosen streams, no stream URL.
                  if (!client) return;
                  try {
                    const userId = user.Id;
                    const quality = liveTvBitrateRequest(item, bitrateValue);
                    // Handed over unbuilt: the cast takes its turn now, and a
                    // cast picked while Auto measures replaces this one.
                    const session = (async () => ({
                      api,
                      userId,
                      receiverName:
                        (await currentReceiverName()) ??
                        receiverNameFor(castDevice),
                      // The receiver knows no Auto: it gets the bitrate measured here, or its own
                      // ceiling for no cap (a cast naming none keeps the previous cast's cap).
                      maxBitrate:
                        (await resolveMaxStreamingBitrate(
                          api,
                          quality,
                          autoBitrateOptions(settings),
                        ).then((bitrate) =>
                          // The link measured is the phone's: a Chromecast
                          // stick freezes on what it would let the server copy.
                          quality === AUTO_BITRATE_VALUE
                            ? autoBitrateOn(bitrate, castDevice?.modelName)
                            : bitrate,
                        )) ?? RECEIVER_UNCAPPED_BITRATE,
                    }))();
                    // The receiver knows none of the app's track choices. Pressed before the
                    // file was listed, the request has none either: work them out now.
                    let { mediaSourceId, audioIndex, subtitleIndex } =
                      playRequest;
                    if (!mediaSourceId && !isLiveTvItem(item)) {
                      const full = await getUserItemData({
                        api,
                        userId,
                        itemId: item.Id,
                      }).catch(() => null);
                      const found = getDefaultPlaySettings(full, settings);
                      mediaSourceId = found.mediaSource?.Id ?? undefined;
                      audioIndex = found.audioIndex;
                      subtitleIndex = found.subtitleIndex;
                    }
                    const outcome = await castToJellyfinReceiver(
                      client,
                      session,
                      {
                        items: [item],
                        startPositionTicks: positionTicks,
                        mediaSourceId,
                        audioStreamIndex: audioIndex,
                        subtitleStreamIndex: subtitleIndex,
                      },
                      RECEIVER_LOAD_TIMEOUT_MS,
                    );

                    const notStarted = castNotStartedMessage(t, outcome);
                    if (notStarted) {
                      writeErrorLog("Chromecast did not start", outcome);
                      Alert.alert(t("player.client_error"), notStarted);
                    } else if (
                      outcome.status === "loaded" &&
                      // state is already set when reopening current media, so skip it here.
                      !isOpeningCurrentlyPlayingMedia
                    ) {
                      showExpandedControls();
                    }
                  } catch (e) {
                    writeErrorLog("Chromecast playback failed", e);
                    Alert.alert(
                      t("player.client_error"),
                      t("player.chromecast_playback_failed"),
                    );
                  }
                }
              });
              break;
            case 1:
              await playMedia(playRequest, { item });
              break;
            case cancelButtonIndex:
              break;
          }
        },
      );
    },
    [
      client,
      castDevice,
      api,
      user,
      showActionSheetWithOptions,
      mediaStatus,
      playMedia,
      settings,
      t,
    ],
  );
};

/**
 * What pressing Play does (resume, downloaded copy, then Chromecast),
 * shared with the detail template's own button.
 */
export const usePlayButtonPress = (
  item: BaseItemDto | undefined,
  selectedOptions: SelectedOptions,
) => {
  const isOffline = useOfflineMode();
  const { t } = useTranslation();
  const { showModal, hideModal } = useGlobalModal();
  const { settings } = useSettings();
  const lightHapticFeedback = useHaptic("light");
  const playMedia = usePlayMedia();

  const castOrDevice = useCastOrDevicePlay();

  const handleNormalPlayFlow = useCallback(
    async (positionTicks: number) => {
      if (!item) return;

      const bitrateValue = toBitrateRequest(selectedOptions.bitrate);
      const playRequest: PlayRequest = {
        itemId: item.Id!,
        audioIndex: selectedOptions.audioIndex,
        // Without a file listed yet, "off" is no choice: the player works out the tracks.
        subtitleIndex: selectedOptions.mediaSource
          ? selectedOptions.subtitleIndex
          : undefined,
        mediaSourceId: selectedOptions.mediaSource?.Id ?? undefined,
        bitrateValue,
        offline: isOffline,
        playbackPositionTicks: positionTicks,
      };
      castOrDevice({ item, playRequest, positionTicks });
    },
    [item, selectedOptions, isOffline, castOrDevice],
  );

  const startPlayback = useCallback(
    async (positionTicks: number) => {
      if (!item) return;

      const downloadedItem = item.Id
        ? getDownloadedItemById(item.Id)
        : undefined;

      if (isOffline && downloadedItem) {
        await playMedia(
          {
            itemId: item.Id!,
            offline: true,
            playbackPositionTicks: positionTicks,
          },
          { item },
        );
        return;
      }

      if (downloadedItem) {
        if (Platform.OS === "android") {
          showModal(
            // Scrolls, so a short window still reaches the second button.
            <SheetScrollView>
              <View className='pb-6'>
                <Text className='text-2xl font-bold mb-2'>
                  {t("player.downloaded_file_title")}
                </Text>
                <Text className='opacity-70 text-base'>
                  {t("player.downloaded_file_message")}
                </Text>
              </View>
              <View className='space-y-3'>
                <Button
                  onPress={() => {
                    hideModal();
                    void playMedia(
                      {
                        itemId: item.Id!,
                        offline: true,
                        playbackPositionTicks: positionTicks,
                      },
                      { item },
                    );
                  }}
                  color='purple'
                >
                  {t("player.play_downloaded_file")}
                </Button>
                <Button
                  onPress={() => {
                    hideModal();
                    handleNormalPlayFlow(positionTicks);
                  }}
                  color='white'
                  variant='border'
                >
                  {t("player.stream_file")}
                </Button>
              </View>
            </SheetScrollView>,
            { enablePanDownToClose: true },
          );
        } else {
          Alert.alert(
            t("player.downloaded_file_title"),
            t("player.downloaded_file_message"),
            [
              {
                text: t("player.downloaded_file_yes"),
                onPress: () => {
                  void playMedia(
                    {
                      itemId: item.Id!,
                      offline: true,
                      playbackPositionTicks: positionTicks,
                    },
                    { item },
                  );
                },
                isPreferred: true,
              },
              {
                text: t("player.downloaded_file_no"),
                onPress: () => {
                  handleNormalPlayFlow(positionTicks);
                },
              },
              {
                text: t("player.downloaded_file_cancel"),
                style: "cancel",
              },
            ],
          );
        }
        return;
      }

      handleNormalPlayFlow(positionTicks);
    },
    [item, isOffline, handleNormalPlayFlow, playMedia, t, showModal, hideModal],
  );

  const onPress = useCallback(() => {
    if (!item) return;

    lightHapticFeedback();

    // Like the TV item page, an in-progress item asks resume or restart, unless
    // the setting turns the prompt off.
    const progressTicks = item.UserData?.PlaybackPositionTicks ?? 0;
    if (progressTicks > 0 && !settings.showResumeDialog) {
      void startPlayback(progressTicks);
      return;
    }
    if (progressTicks > 0) {
      Alert.alert(
        t("item_card.resume_playback"),
        t("item_card.resume_playback_description"),
        [
          {
            text: t("common.cancel"),
            style: "cancel",
          },
          {
            text: t("item_card.play_from_start"),
            onPress: () => void startPlayback(0),
          },
          {
            text: t("item_card.continue_from", {
              time: formatDuration(progressTicks),
            }),
            onPress: () => void startPlayback(progressTicks),
            isPreferred: true,
          },
        ],
      );
      return;
    }

    void startPlayback(0);
  }, [item, lightHapticFeedback, startPlayback, t, settings.showResumeDialog]);

  return onPress;
};

export const PlayButton: React.FC<Props> = ({
  item,
  selectedOptions,
  colors,
  disabled,
}: Props) => {
  const isOffline = useOfflineMode();
  const client = useCastClient();
  const { t } = useTranslation();

  const { enabled: inSyncPlayGroup } = useSyncPlay();

  const onPress = usePlayButtonPress(item, selectedOptions);

  const {
    effectiveColors,
    animatedAverageStyle,
    animatedPrimaryStyle,
    animatedWidthStyle,
    animatedTextStyle,
  } = usePlayButtonAnimation(item, colors);

  return (
    <TouchableOpacity
      disabled={!item || !!disabled}
      accessibilityLabel={t("accessibility.play_button")}
      accessibilityHint={t("accessibility.play_hint")}
      onPress={onPress}
      className={"relative flex-1"}
    >
      <View className='absolute w-full h-full top-0 left-0 rounded-full z-10 overflow-hidden'>
        <Animated.View
          style={[
            animatedPrimaryStyle,
            animatedWidthStyle,
            {
              height: "100%",
            },
          ]}
        />
      </View>

      <Animated.View
        style={[animatedAverageStyle, { opacity: 0.5 }]}
        className='absolute w-full h-full top-0 left-0 rounded-full'
      />
      <View
        style={{
          borderWidth: 1,
          borderColor: effectiveColors.primary,
          borderStyle: "solid",
        }}
        className='flex flex-row items-center justify-center bg-transparent rounded-full z-20 h-12 w-full '
      >
        <View className='flex flex-row items-center space-x-2'>
          <Animated.Text style={[animatedTextStyle, { fontWeight: "bold" }]}>
            {runtimeTicksToMinutes(
              (item?.RunTimeTicks || 0) -
                (item?.UserData?.PlaybackPositionTicks || 0),
            )}
            {(item?.UserData?.PlaybackPositionTicks || 0) > 0 && " left"}
          </Animated.Text>
          <Animated.Text style={animatedTextStyle}>
            <Ionicons name='play-circle' size={24} />
          </Animated.Text>
          {client && (
            <Animated.Text testID='play-button-cast' style={animatedTextStyle}>
              <Feather name='cast' size={22} />
            </Animated.Text>
          )}
          {/* In a group this button plays for everyone in it. Downloads
              stay solo, so they keep the plain button. */}
          {inSyncPlayGroup && !isOffline && (
            <Animated.Text
              testID='play-button-syncplay'
              style={animatedTextStyle}
            >
              <Ionicons name='people' size={22} />
            </Animated.Text>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
};
