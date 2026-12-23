import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useSegments } from "expo-router";
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View, type ViewProps } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVHorizontalList } from "@/components/tv/TVHorizontalList";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import useRouter from "@/hooks/useAppRouter";
import { useSimilarItems } from "@/hooks/useSimilarItems";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";

interface TVSimilarItemsProps extends ViewProps {
  item?: Pick<BaseItemDto, "Id" | "Type"> | null;
  /** Horizontal padding of the page, so the row can scroll under it */
  horizontalPadding?: number;
}

/**
 * Named with the TV prefix: as `SimilarItems.tv.tsx`, Metro under EXPO_TV=1
 * would hand it to every import of the mobile `SimilarItems`. It draws nothing
 * until there is something to show: an empty row is one more focus stop.
 */
export const TVSimilarItems: React.FC<TVSimilarItemsProps> = ({
  item,
  horizontalPadding,
  ...props
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const segments = useSegments();
  const from = (segments as string[])[2] || "(home)";
  const { showItemActions } = useTVItemActionModal();
  const { data: similarItems = [] } = useSimilarItems(item);

  const renderItem = useCallback(
    ({ item: similar }: { item: BaseItemDto }) => (
      <TVPosterCard
        item={similar}
        orientation='vertical'
        onPress={() => router.push(getItemNavigation(similar, from) as any)}
        onLongPress={() => showItemActions(similar)}
      />
    ),
    [from, router, showItemActions],
  );

  const keyExtractor = useCallback((similar: BaseItemDto) => similar.Id!, []);

  if (similarItems.length === 0) return null;

  return (
    <View {...TV_SNAP_ROW} {...props}>
      <TVSectionTitle>{t("item_card.similar_items")}</TVSectionTitle>

      <TVHorizontalList
        data={similarItems}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        horizontalPadding={horizontalPadding}
      />
    </View>
  );
};
