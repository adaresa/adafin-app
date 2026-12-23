import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import React, { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { TVHorizontalList } from "./TVHorizontalList";
import { TVPosterCard } from "./TVPosterCard";
import { TVSectionTitle } from "./TVSectionTitle";

export interface TVCollectionsSectionProps {
  collections: BaseItemDto[];
  onCollectionPress: (collection: BaseItemDto) => void;
  /** Horizontal padding of the page, so the row can scroll edge to edge. */
  horizontalPadding?: number;
}

export const TVCollectionsSection: React.FC<TVCollectionsSectionProps> =
  React.memo(({ collections, onCollectionPress, horizontalPadding }) => {
    const { t } = useTranslation();

    const renderItem = useCallback(
      ({ item: collection }: { item: BaseItemDto }) => (
        <TVPosterCard
          item={collection}
          onPress={() => onCollectionPress(collection)}
        />
      ),
      [onCollectionPress],
    );

    const keyExtractor = useCallback(
      (collection: BaseItemDto, index: number) =>
        collection.Id ?? String(index),
      [],
    );

    if (collections.length === 0) {
      return null;
    }

    return (
      <View {...TV_SNAP_ROW}>
        <TVSectionTitle>{t("item_card.collections")}</TVSectionTitle>
        <TVHorizontalList
          data={collections}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          horizontalPadding={horizontalPadding}
        />
      </View>
    );
  });
