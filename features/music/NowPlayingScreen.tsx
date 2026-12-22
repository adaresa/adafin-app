import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { type Href, router as rootRouter } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import TextTicker from "react-native-text-ticker";
import {
  DraggableQueueList,
  type QueueRow,
} from "@/components/common/DraggableQueueList";
import { MINI_PLAYER_ARTWORK_SIZE } from "@/constants/Music";
import { tide } from "@/design/colors";
import { AmbientBackdrop } from "@/design/components/AmbientBackdrop";
import { EmptyState } from "@/design/components/EmptyState";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { duration, PRESS_SCALE_SMALL, popFrom, spring } from "@/design/motion";
import { elevation, radii, sizes } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "@/design/type";
import { useReduceMotion } from "@/design/useReduceMotion";
import { useMusicCast } from "@/features/music/useMusicCast";
import useRouter from "@/hooks/useAppRouter";
import { useFavorite } from "@/hooks/useFavorite";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { squareArtworkSide } from "@/utils/artworkSize";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { CreatePlaylistModal } from "./CreatePlaylistModal";
import { musicFileDetails } from "./fileDetails";
import { MusicArtwork } from "./MusicArtwork";
import {
  NowPlayingFooter,
  SongProgress,
  Transport,
} from "./NowPlayingControls";
import { PlaylistPickerSheet } from "./PlaylistPickerSheet";
import { TrackOptionsSheet } from "./TrackOptionsSheet";
import { artistLine } from "./trackList";

const MARGIN = 26;
/** A paused song's cover steps back a little. */
const PAUSED_SCALE = 0.88;
const QUEUE_ARTWORK = 46;
/** A long name slides past at reading pace. */
const TICKER_MS_PER_LETTER = 250;
const TICKER_MIN_MS = 4000;

export function NowPlayingScreen() {
  return (
    // The page is a modal of its own, over the app's sheets.
    <BottomSheetModalProvider>
      <NowPlaying />
    </BottomSheetModalProvider>
  );
}

function NowPlaying() {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [queueOpen, setQueueOpen] = useState(false);
  const { isConnected: isCastConnected } = useMusicCast({
    api,
    userId: user?.Id,
  });
  const { currentTrack } = useMusicPlayer();

  const imageUrl = useMemo(() => {
    const side = squareArtworkSide(window, { inset: 2 * MARGIN });
    return getItemImageUrl(api, currentTrack, "album", {
      width: side,
      height: side,
    });
  }, [api, currentTrack, window]);

  const previewUrl = useMemo(
    () =>
      getItemImageUrl(api, currentTrack, "album", {
        width: MINI_PLAYER_ARTWORK_SIZE,
        height: MINI_PLAYER_ARTWORK_SIZE,
      }),
    [api, currentTrack],
  );

  const wide = window.width > window.height;
  // iOS shows the page as a card that keeps clear of the status bar itself.
  const paddingTop = Platform.OS === "android" ? insets.top : 0;

  return (
    <View
      style={[
        styles.page,
        {
          paddingTop,
          paddingBottom: Math.max(insets.bottom, 12),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <AmbientBackdrop
        image={imageUrl ? { uri: imageUrl, aspect: 1, fit: "fill" } : undefined}
      />
      <TopBar onClose={() => router.back()} />
      {currentTrack ? (
        <View style={wide ? styles.sideBySide : styles.stacked}>
          <Animated.View
            key={queueOpen ? "queue" : "cover"}
            entering={FadeIn.duration(duration.base)}
            style={styles.stage}
          >
            {queueOpen ? (
              <Queue />
            ) : (
              <Cover uri={imageUrl} previewUri={previewUrl} />
            )}
          </Animated.View>
          <View style={[styles.panel, wide && styles.panelBeside]}>
            {queueOpen && !wide ? null : <SongTitle />}
            <SongProgress />
            <Transport />
            <NowPlayingFooter
              isCastConnected={isCastConnected}
              queueOpen={queueOpen}
              onToggleQueue={() => setQueueOpen((open) => !open)}
            />
          </View>
        </View>
      ) : (
        <EmptyState
          title={t("music.no_track_playing")}
          message={t("music.no_track_playing_message")}
        />
      )}
    </View>
  );
}

function TopBar({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { currentTrack, mediaSource, isTranscoding, stop } = useMusicPlayer();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  // The app's router, not the page's: the page has gone back by then.
  const leaveFor = useCallback(
    (href: Href) => {
      onClose();
      rootRouter.push(href);
    },
    [onClose],
  );

  return (
    <View style={styles.bar}>
      <BarButton
        icon='chevronDown'
        accessibilityLabel={t("music.close_player")}
        onPress={onClose}
      />
      <View style={styles.barTitle} accessible accessibilityRole='header'>
        <TideText
          variant='eyebrow'
          color='text2'
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        >
          {t("music.now_playing")}
        </TideText>
        {currentTrack?.Album ? (
          <TideText
            variant='secondary'
            numberOfLines={1}
            maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          >
            {currentTrack.Album}
          </TideText>
        ) : null}
      </View>
      {currentTrack ? (
        <BarButton
          icon='more'
          accessibilityLabel={t("music.options_for", {
            name: currentTrack.Name,
          })}
          onPress={() => setOptionsOpen(true)}
        />
      ) : (
        <View style={styles.barButton} />
      )}
      <TrackOptionsSheet
        open={optionsOpen}
        setOpen={setOptionsOpen}
        track={currentTrack}
        onAddToPlaylist={() => setPickerOpen(true)}
        onNavigate={leaveFor}
        onStop={() => {
          stop();
          onClose();
        }}
        fileDetails={musicFileDetails(t, mediaSource, isTranscoding)}
      />
      <PlaylistPickerSheet
        open={pickerOpen}
        setOpen={setPickerOpen}
        trackToAdd={currentTrack}
        onCreateNew={() => setCreateOpen(true)}
      />
      <CreatePlaylistModal
        open={createOpen}
        setOpen={setCreateOpen}
        initialTrackId={currentTrack?.Id}
      />
    </View>
  );
}

function BarButton({
  icon,
  accessibilityLabel,
  onPress,
}: {
  icon: "chevronDown" | "more";
  accessibilityLabel: string;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      scale={PRESS_SCALE_SMALL}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      style={styles.barButton}
    >
      <TideIcon name={icon} size={22} color={tide.text} />
    </PressableScale>
  );
}

/** As large as the space over the controls lets it be. */
function Cover({
  uri,
  previewUri,
}: {
  uri: string | null;
  previewUri: string | null;
}) {
  const { isPlaying, isLoading } = useMusicPlayer();
  const reduceMotion = useReduceMotion();
  const [side, setSide] = useState(0);
  const forward = isPlaying || isLoading || reduceMotion;
  const scale = useSharedValue(forward ? 1 : PAUSED_SCALE);

  useEffect(() => {
    scale.value = withSpring(forward ? 1 : PAUSED_SCALE, spring.settle);
  }, [forward, scale]);
  const style = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const measure = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSide(Math.floor(Math.min(width, height)));
  };
  return (
    <View style={styles.coverSpace}>
      <View style={styles.coverBox} onLayout={measure}>
        {side > 0 ? (
          <Animated.View style={[styles.cover, elevation.overlap, style]}>
            <MusicArtwork
              size={side}
              kind='track'
              uri={uri}
              previewUri={previewUri}
              radius={radii.group}
            />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

function SongTitle() {
  const { t } = useTranslation();
  const { currentTrack } = useMusicPlayer();
  const reduceMotion = useReduceMotion();
  const { isFavorite, toggleFavorite } = useFavorite(
    currentTrack ?? { Id: "" },
  );
  const artist = artistLine(currentTrack);
  const line = (text: string, style: object, delay: number) => (
    <TextTicker
      key={text}
      style={style}
      duration={Math.max(TICKER_MIN_MS, text.length * TICKER_MS_PER_LETTER)}
      loop
      bounce={false}
      repeatSpacer={80}
      marqueeDelay={delay}
      scroll={false}
      animationType='scroll'
      easing={(value) => value}
      disabled={reduceMotion}
      maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
    >
      {text}
    </TextTicker>
  );
  return (
    <View style={styles.titleRow}>
      <View
        style={styles.titles}
        // Once: a name that slides is drawn twice.
        accessible
        accessibilityLabel={[currentTrack?.Name, artist]
          .filter(Boolean)
          .join(", ")}
      >
        {line(currentTrack?.Name ?? "", styles.title, 1500)}
        {artist ? line(artist, styles.artist, 2000) : null}
      </View>
      <PressableScale
        onPress={toggleFavorite}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityLabel={t("adafin.detail.favorite")}
        accessibilityState={{ selected: Boolean(isFavorite) }}
        style={styles.favorite}
      >
        <StateTransition
          stateKey={isFavorite ? "on" : "off"}
          popFrom={popFrom.glyph}
        >
          <TideIcon
            name={isFavorite ? "favoriteFilled" : "favorite"}
            size={25}
            color={isFavorite ? tide.accentText : tide.text}
          />
        </StateTransition>
      </PressableScale>
    </View>
  );
}

function Queue() {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const {
    queue,
    queueIndex,
    isPlaying,
    jumpToIndex,
    removeFromQueue,
    reorderQueue,
    canEditQueue,
  } = useMusicPlayer();
  const rows = useMemo<QueueRow[]>(
    () =>
      queue.map((item, index) => ({
        key: `${item.Id}-${index}`,
        title: item.Name ?? "",
        subtitle: artistLine(item) || undefined,
        imageUrl: getItemImageUrl(api, item, "album", {
          width: QUEUE_ARTWORK,
          height: QUEUE_ARTWORK,
        }),
      })),
    [api, queue],
  );

  const move = useCallback(
    (from: number, to: number) => {
      const next = [...queue];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      reorderQueue(next);
    },
    [queue, reorderQueue],
  );

  return (
    <DraggableQueueList
      testID='music-queue'
      rows={rows}
      currentIndex={queueIndex}
      icon='music'
      header={t("music.queue_position", {
        position: queueIndex + 1,
        total: queue.length,
      })}
      emptyText={t("music.queue_empty")}
      editable={canEditQueue}
      playing={isPlaying}
      onPressRow={jumpToIndex}
      onRemoveRow={removeFromQueue}
      onMoveRow={move}
    />
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  stacked: { flex: 1 },
  sideBySide: { flex: 1, flexDirection: "row" },
  stage: { flex: 1 },
  panel: { paddingHorizontal: MARGIN },
  panelBeside: { flex: 1, justifyContent: "center" },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  barButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  barTitle: { flex: 1, alignItems: "center", gap: 3 },
  coverSpace: {
    flex: 1,
    paddingHorizontal: MARGIN,
    paddingTop: 12,
    paddingBottom: 20,
  },
  coverBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  cover: { borderRadius: radii.group, backgroundColor: tide.surface },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  titles: { flex: 1, minWidth: 0 },
  title: { ...type.detailTitle, lineHeight: 34, color: tide.text },
  artist: { ...type.body, color: tide.text2, marginTop: 2 },
  favorite: {
    width: sizes.minTarget,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -9,
  },
});
