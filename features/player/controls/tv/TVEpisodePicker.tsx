import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useAtomValue } from "jotai";
import { type FC, memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  View,
} from "react-native";
import { useTVFocusAnimation } from "@/components/tv/hooks/useTVFocusAnimation";
import { TVOptionRow } from "@/components/tv/TVOptionRow";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAPS } from "@/constants/TVScroll";
import { tide, withAlpha } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { ProgressOverlay } from "@/design/components/cardParts";
import { apiAtom } from "@/providers/JellyfinProvider";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { scaleSize } from "@/utils/scaleSize";
import { seasonLabel } from "@/utils/seasonLabel";
import { useEpisodePicker } from "../hooks/useEpisodePicker";

const THUMB_WIDTH = scaleSize(288);
const ROW_PADDING = scaleSize(16);
const ROW_HEIGHT = (THUMB_WIDTH * 9) / 16 + ROW_PADDING * 2;
const ROW_GAP = scaleSize(12);
const STRIDE = ROW_HEIGHT + ROW_GAP;

/** The show's seasons on the left, the picked one's episodes beside them. */
export const TVEpisodePicker: FC<{
  item: BaseItemDto;
  onPick: (episode: BaseItemDto) => void;
}> = ({ item, onPick }) => {
  const { t } = useTranslation();
  const {
    seasons,
    seasonIndex,
    pickSeason,
    seasonId,
    episodes,
    isLoading,
    failed,
  } = useEpisodePicker(item);
  const playing = (episodes ?? []).findIndex(({ Id }) => Id === item.Id);
  const start = Math.max(0, playing);

  return (
    <View style={styles.columns}>
      {seasons.length > 1 ? (
        <TVFocusGuideView autoFocus style={styles.seasons}>
          <ScrollView {...TV_SNAPS} showsVerticalScrollIndicator={false}>
            {seasons.map((season) => (
              <TVOptionRow
                key={season.Id}
                label={seasonLabel(t, season.Name, season.IndexNumber)}
                selected={season.IndexNumber === seasonIndex}
                onPress={() => pickSeason(season.IndexNumber)}
              />
            ))}
          </ScrollView>
        </TVFocusGuideView>
      ) : null}
      <TVFocusGuideView autoFocus style={styles.episodes}>
        {failed ? (
          <View style={styles.state}>
            <TVText color='text2'>{t("item_card.episodes_load_failed")}</TVText>
          </View>
        ) : !episodes || isLoading ? (
          <View style={styles.state}>
            <ActivityIndicator size='large' color={tide.text} />
          </View>
        ) : (
          <FlatList
            // A new season opens at its own start, or at the one playing.
            key={seasonId}
            data={episodes}
            keyExtractor={(episode) => episode.Id ?? ""}
            showsVerticalScrollIndicator={false}
            removeClippedSubviews={false}
            initialScrollIndex={Math.max(0, start - 1)}
            getItemLayout={(_, index) => ({
              length: STRIDE,
              offset: STRIDE * index,
              index,
            })}
            contentContainerStyle={styles.list}
            renderItem={({ item: episode }) => (
              <EpisodeRow
                episode={episode}
                current={episode.Id === item.Id}
                onPick={onPick}
              />
            )}
          />
        )}
      </TVFocusGuideView>
    </View>
  );
};

const EpisodeRow = memo(
  ({
    episode,
    current,
    onPick,
  }: {
    episode: BaseItemDto;
    current: boolean;
    onPick: (episode: BaseItemDto) => void;
  }) => {
    const api = useAtomValue(apiAtom);
    const { t } = useTranslation();
    const { focused, handleFocus, handleBlur } = useTVFocusAnimation();
    const unit = useMemo(
      () => unitFromJellyfin(episode, { api, t, wideWidth: THUMB_WIDTH }),
      [episode, api, t],
    );
    if (!unit) return null;

    const detail = current
      ? t("player.now_watching")
      : [unit.detail, unit.statusLabel].filter(Boolean).join(" · ");

    return (
      <Pressable
        onPress={() => onPick(episode)}
        onFocus={handleFocus}
        onBlur={handleBlur}
        // Only the one playing: a season picked by hand keeps the focus on it.
        hasTVPreferredFocus={current}
        accessibilityRole='button'
        accessibilityLabel={unit.accessibilityLabel}
        accessibilityState={{ selected: current }}
        style={[styles.row, focused && styles.focused]}
      >
        <View style={styles.thumb}>
          <CardImage
            image={unit.wide}
            placeholder={unit.rowTitle}
            radius={scaleSize(12)}
          >
            <ProgressOverlay card={unit} />
          </CardImage>
        </View>
        <View style={styles.text}>
          <TVText variant='label' numberOfLines={1}>
            {unit.rowTitle}
          </TVText>
          {detail ? (
            <TVText
              variant='caption'
              color={current ? "accentText" : "text2"}
              numberOfLines={1}
            >
              {detail}
            </TVText>
          ) : null}
          {episode.Overview ? (
            <TVText variant='caption' color='text2' numberOfLines={2}>
              {episode.Overview}
            </TVText>
          ) : null}
        </View>
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  columns: { flex: 1, flexDirection: "row" },
  seasons: { width: scaleSize(400) },
  episodes: { flex: 1 },
  state: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingRight: scaleSize(40), paddingLeft: scaleSize(16) },
  row: {
    height: ROW_HEIGHT,
    marginBottom: ROW_GAP,
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(24),
    paddingHorizontal: ROW_PADDING,
    borderRadius: scaleSize(22),
    borderWidth: scaleSize(4),
    borderColor: withAlpha(tide.text, 0),
  },
  focused: {
    borderColor: tide.text,
    backgroundColor: withAlpha(tide.text, 0.12),
  },
  thumb: { width: THUMB_WIDTH },
  text: { flex: 1, minWidth: 0, gap: scaleSize(6) },
});
