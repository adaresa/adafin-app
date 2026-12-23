import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtom } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { Chip } from "@/design/components/Chip";
import { ProgressOverlay } from "@/design/components/cardParts";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { apiAtom } from "@/providers/JellyfinProvider";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { seasonLabel } from "@/utils/seasonLabel";
import { useEpisodePicker } from "./hooks/useEpisodePicker";
import { listStart } from "./panels/listStart";
import { usePanelEndPadding } from "./panels/PlayerPanel";

type Props = {
  item: BaseItemDto;
  goToItem: (item: BaseItemDto) => void;
};

const THUMB_WIDTH = 124;
const THUMB_HEIGHT = (THUMB_WIDTH * 9) / 16;
const ROW_PADDING = 10;
/** A title, its runtime and three lines of overview. */
const TEXT_HEIGHT = 19 + 3 + 17 + 4 + 3 * 16;

/** The show's episodes, in a panel beside the video it is playing. */
export const EpisodeList: React.FC<Props> = ({ item, goToItem }) => {
  const { t } = useTranslation();
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const end = usePanelEndPadding();
  const {
    seasons,
    seasonIndex,
    pickSeason,
    seasonId,
    episodes,
    isLoading,
    failed,
  } = useEpisodePicker(item);

  const rowHeight =
    ROW_PADDING * 2 +
    Math.max(THUMB_HEIGHT, TEXT_HEIGHT * Math.max(1, fontScale));
  const currentIndex = Math.max(
    0,
    (episodes ?? []).findIndex((episode) => episode.Id === item.Id),
  );

  return (
    <View style={styles.fill}>
      {seasons.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.seasons}
          contentContainerStyle={styles.seasonsContent}
        >
          {seasons.map((season) => (
            <Chip
              key={season.Id}
              label={seasonLabel(t, season.Name, season.IndexNumber)}
              selected={season.IndexNumber === seasonIndex}
              onPress={() => pickSeason(season.IndexNumber)}
            />
          ))}
        </ScrollView>
      ) : null}
      {failed ? (
        <View style={styles.loading}>
          <TideText variant='bodySmall' color='text2'>
            {t("item_card.episodes_load_failed")}
          </TideText>
        </View>
      ) : !episodes || isLoading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={tide.text} />
        </View>
      ) : (
        <FlatList
          // A new season opens at its own start, or at the one playing.
          key={seasonId}
          data={episodes}
          keyExtractor={(episode) => episode.Id ?? ""}
          initialNumToRender={6}
          {...listStart({
            index: currentIndex,
            count: episodes.length,
            rowHeight,
            windowHeight,
          })}
          getItemLayout={(_, index) => ({
            length: rowHeight,
            offset: rowHeight * index,
            index,
          })}
          contentContainerStyle={{ paddingBottom: end }}
          renderItem={({ item: episode }) => (
            <EpisodeRow
              episode={episode}
              height={rowHeight}
              current={episode.Id === item.Id}
              onPress={goToItem}
            />
          )}
        />
      )}
    </View>
  );
};

const EpisodeRow = ({
  episode,
  height,
  current,
  onPress,
}: {
  episode: BaseItemDto;
  height: number;
  current: boolean;
  onPress: (episode: BaseItemDto) => void;
}) => {
  const [api] = useAtom(apiAtom);
  const { t } = useTranslation();
  const unit = useMemo(
    () => unitFromJellyfin(episode, { api, t, wideWidth: THUMB_WIDTH }),
    [episode, api, t],
  );
  if (!unit) return null;

  const detail = current
    ? t("player.now_watching")
    : [unit.detail, unit.statusLabel].filter(Boolean).join(" · ");

  return (
    <PressableScale
      highlight={tide.surface2}
      // The one playing has nowhere to go.
      onPress={current ? undefined : () => onPress(episode)}
      accessibilityRole='button'
      accessibilityLabel={unit.accessibilityLabel}
      accessibilityState={{ selected: current }}
      style={[styles.row, { height }]}
    >
      <View style={styles.thumb}>
        <CardImage image={unit.wide} placeholder={unit.rowTitle}>
          <ProgressOverlay card={unit} />
        </CardImage>
      </View>
      <View style={styles.text}>
        <TideText variant='rowTitle' numberOfLines={1}>
          {unit.rowTitle}
        </TideText>
        {detail ? (
          <TideText
            variant='secondary'
            color={current ? "accentText" : "text2"}
            numberOfLines={1}
            style={styles.detail}
          >
            {detail}
          </TideText>
        ) : null}
        {episode.Overview ? (
          <TideText
            variant='caption'
            color='text3'
            numberOfLines={3}
            style={styles.overview}
          >
            {episode.Overview}
          </TideText>
        ) : null}
      </View>
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  seasons: { flexGrow: 0 },
  seasonsContent: {
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 10,
  },
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: ROW_PADDING,
    overflow: "hidden",
  },
  thumb: { width: THUMB_WIDTH },
  text: { flex: 1, minWidth: 0 },
  detail: { marginTop: 3 },
  overview: { marginTop: 4 },
});
