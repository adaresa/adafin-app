import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, FlatList, StyleSheet, View } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVHorizontalList } from "@/components/tv/TVHorizontalList";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVPosterPill } from "@/components/tv/TVPosterPill";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAP_ROW, TV_SNAPS } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import useRouter from "@/hooks/useAppRouter";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { useUpcomingEpisodes } from "@/hooks/useUpcomingEpisodes";
import { scaleSize } from "@/utils/scaleSize";
import type { AirDayGroup } from "@/utils/upcomingEpisodes";

type Props = {
  /** Every library when left out. */
  parentId?: string;
};

export const TVUpcoming: React.FC<Props> = ({ parentId }) => {
  const { t } = useTranslation();
  const sizes = useScaledTVSizes();
  const router = useRouter();
  const { showItemActions } = useTVItemActionModal();
  const { groups, isLoading, isError, isFetchingNextPage, loadMore } =
    useUpcomingEpisodes(parentId);
  const { dayLabel, timeLabel } = useEpisodeAirLabels();
  const padding = sizes.padding.horizontal;
  // The first card takes the focus once: rows far from view unmount and a
  // refetch can change the first day, and neither may pull the focus back.
  const [focusGiven, setFocusGiven] = useState(false);

  const renderGroup = useCallback(
    ({ item: group, index: row }: { item: AirDayGroup; index: number }) => (
      <View
        {...TV_SNAP_ROW}
        style={{ paddingHorizontal: padding, overflow: "visible" }}
      >
        <TVSectionTitle>{dayLabel(group.day)}</TVSectionTitle>
        <TVHorizontalList
          data={group.items}
          keyExtractor={(episode: BaseItemDto) => episode.Id!}
          horizontalPadding={padding}
          renderItem={({ item: episode, index }) => {
            const time = timeLabel(episode);
            return (
              <TVPosterCard
                item={episode}
                orientation='horizontal'
                displayShowName
                // The only preferred focus on the screen: nothing above the
                // list can take it.
                hasTVPreferredFocus={!focusGiven && row === 0 && index === 0}
                onFocus={() => setFocusGiven(true)}
                onPress={() =>
                  router.push(getItemNavigation(episode, "(libraries)") as any)
                }
                onLongPress={() => showItemActions(episode)}
                overlay={time ? <TVPosterPill label={time} /> : undefined}
              />
            );
          }}
        />
      </View>
    ),
    [padding, focusGiven, dayLabel, timeLabel, router, showItemActions],
  );

  return (
    <View style={styles.page}>
      {/* A sibling of the list, not its header. */}
      <TVText
        variant='title'
        numberOfLines={1}
        style={[styles.title, { marginHorizontal: padding }]}
      >
        {t("upcoming.title")}
      </TVText>
      {isLoading ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : groups.length === 0 ? (
        <TVPageNote
          title={
            isError
              ? t("common.something_went_wrong")
              : t("upcoming.no_episodes")
          }
        />
      ) : (
        <FlatList
          {...TV_SNAPS}
          data={groups}
          keyExtractor={(group) => group.day}
          renderItem={renderGroup}
          removeClippedSubviews={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.days}
          onEndReached={loadMore}
          onEndReachedThreshold={1}
          ListFooterComponent={
            isFetchingNextPage ? (
              <ActivityIndicator size='large' color={tide.text2} />
            ) : undefined
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  page: { flex: 1, paddingTop: scaleSize(96), backgroundColor: tide.bg },
  title: { marginBottom: scaleSize(32) },
  days: { gap: scaleSize(40), paddingBottom: scaleSize(120) },
});
