import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useSegments } from "expo-router";
import { type FC, useCallback } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { TVRowTitle } from "./TVCardRow";
import { TVFocusRow } from "./TVFocusRow";
import { TVPosterCard } from "./TVPosterCard";

/** A named row of films and shows that open their pages. Nothing without items. */
export const TVItemRow: FC<{
  title: string;
  items: BaseItemDto[] | undefined;
  onItemFocus?: (item: BaseItemDto) => void;
}> = ({ title, items, onItemFocus }) => {
  const { posters, padding, gaps } = useScaledTVSizes();
  const router = useRouter();
  const from = (useSegments() as string[])[2] || "(home)";
  const { showItemActions } = useTVItemActionModal();
  const open = useCallback(
    (item: BaseItemDto) => router.push(getItemNavigation(item, from) as any),
    [router, from],
  );
  if (!items?.length) return null;
  return (
    <View {...TV_SNAP_ROW}>
      <TVRowTitle>{title}</TVRowTitle>
      <TVFocusRow>
        <FlatList
          horizontal
          data={items}
          keyExtractor={(item) => item.Id!}
          renderItem={({ item }) => (
            <TVPosterCard
              item={item}
              width={posters.poster}
              onPress={open}
              onLongPress={showItemActions}
              onFocus={onItemFocus}
            />
          )}
          showsHorizontalScrollIndicator={false}
          removeClippedSubviews={false}
          initialNumToRender={8}
          windowSize={5}
          style={styles.list}
          contentContainerStyle={{
            paddingHorizontal: padding.horizontal,
            paddingVertical: gaps.small,
            gap: gaps.item,
          }}
        />
      </TVFocusRow>
    </View>
  );
};

const styles = StyleSheet.create({ list: { overflow: "visible" } });
