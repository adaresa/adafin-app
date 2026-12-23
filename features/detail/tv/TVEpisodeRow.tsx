import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { memo, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  StyleSheet,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import { TVMediaCard } from "@/components/tv/TVMediaCard";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide } from "@/design/colors";
import { radii } from "@/design/space";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { apiAtom } from "@/utils/atoms/api";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { scaleSize } from "@/utils/scaleSize";

const CARD_WIDTH = scaleSize(440);
const GAP = scaleSize(28);
const STRIDE = CARD_WIDTH + GAP;
const SKELETON_CARDS = 5;

export interface TVEpisodeRowProps {
  episodes: BaseItemDto[];
  /** Where the row opens and the focus comes in: the one to watch next, or the page's own. */
  startId?: string | null;
  loading?: boolean;
  /** Said in the row's place when it has no episodes. */
  emptyText: string;
  onPress: (episode: BaseItemDto) => void;
  onLongPress: (episode: BaseItemDto) => void;
}

/** A season's episodes along the page, each with what it is about. */
export function TVEpisodeRow({
  episodes,
  startId,
  loading = false,
  emptyText,
  onPress,
  onLongPress,
}: TVEpisodeRowProps) {
  const { padding } = useScaledTVSizes();
  const margin = padding.horizontal;
  const [startView, setStartView] = useState<ViewInstance | null>(null);
  const start = Math.max(
    0,
    episodes.findIndex(({ Id }) => Id === startId),
  );

  const renderItem = useCallback(
    ({ item, index }: { item: BaseItemDto; index: number }) => (
      <EpisodeCard
        episode={item}
        onPress={onPress}
        onLongPress={onLongPress}
        refSetter={index === start ? setStartView : undefined}
      />
    ),
    [start, onPress, onLongPress],
  );

  if (episodes.length === 0) {
    return loading ? (
      <RowSkeleton />
    ) : (
      <TVText color='text2'>{emptyText}</TVText>
    );
  }

  return (
    <TVFocusGuideView
      autoFocus
      destinations={startView ? [startView] : undefined}
      style={{ marginHorizontal: -margin }}
    >
      <FlatList
        horizontal
        data={episodes}
        keyExtractor={keyOf}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        style={styles.list}
        contentContainerStyle={{
          paddingHorizontal: margin,
          paddingVertical: scaleSize(14),
        }}
        ItemSeparatorComponent={Gap}
        initialScrollIndex={start}
        getItemLayout={(_, index) => ({
          length: STRIDE,
          offset: STRIDE * index,
          index,
        })}
        removeClippedSubviews={false}
        initialNumToRender={6}
        windowSize={5}
      />
    </TVFocusGuideView>
  );
}

const keyOf = (episode: BaseItemDto) => episode.Id ?? "";
const Gap = () => <View style={styles.gap} />;

const EpisodeCard = memo(function EpisodeCard({
  episode,
  onPress,
  onLongPress,
  refSetter,
}: {
  episode: BaseItemDto;
  onPress: (episode: BaseItemDto) => void;
  onLongPress: (episode: BaseItemDto) => void;
  refSetter?: (view: ViewInstance | null) => void;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const typography = useScaledTVTypography();
  const { availabilityLabel } = useEpisodeAirLabels();
  // An episode with no file says so, rather than looking like one that plays.
  const unavailable = availabilityLabel(episode);
  const card = useMemo(() => {
    const unit = unitFromJellyfin(episode, { api, t, wideWidth: CARD_WIDTH });
    if (!unit) return undefined;
    return {
      ...unit,
      title: unit.rowTitle,
      subtitle:
        unavailable ??
        ([unit.detail, unit.statusLabel].filter(Boolean).join(" · ") || " "),
    };
  }, [episode, api, t, unavailable]);
  const press = useCallback(() => onPress(episode), [onPress, episode]);
  const longPress = useCallback(
    () => onLongPress(episode),
    [onLongPress, episode],
  );
  if (!card) return null;
  return (
    <View style={{ width: CARD_WIDTH }}>
      <TVMediaCard
        card={card}
        shape='wide'
        width={CARD_WIDTH}
        plays={!unavailable}
        onPress={press}
        onLongPress={longPress}
        refSetter={refSetter}
      />
      {episode.Overview ? (
        <TVText
          variant='caption'
          color='text2'
          numberOfLines={3}
          style={[
            styles.overview,
            { lineHeight: Math.round(typography.callout * 1.35) },
          ]}
        >
          {episode.Overview}
        </TVText>
      ) : null}
    </View>
  );
});

/** The cards' own shape, so the page below stays where it is when they arrive. */
function RowSkeleton() {
  return (
    <View
      testID='tv-episodes-skeleton'
      style={styles.skeleton}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {Array.from({ length: SKELETON_CARDS }, (_, index) => (
        <View key={index} style={{ width: CARD_WIDTH }}>
          <View style={styles.still} />
          <View style={[styles.line, { width: "70%" }]} />
          <View style={[styles.line, { width: "40%" }]} />
          <View style={styles.words} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { overflow: "visible" },
  gap: { width: GAP },
  overview: { marginTop: scaleSize(8) },
  skeleton: {
    flexDirection: "row",
    gap: GAP,
    paddingVertical: scaleSize(14),
    overflow: "hidden",
  },
  still: {
    aspectRatio: 16 / 9,
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
  line: {
    marginTop: scaleSize(16),
    height: scaleSize(22),
    borderRadius: scaleSize(6),
    backgroundColor: tide.surface,
  },
  words: { height: scaleSize(100) },
});
