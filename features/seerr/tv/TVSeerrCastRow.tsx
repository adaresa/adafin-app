import { useTranslation } from "react-i18next";
import { FlatList, StyleSheet, View } from "react-native";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVPersonCard } from "@/components/tv/TVPersonCard";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TV_SNAP_ROW } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import type { SeerrApi } from "@/features/seerr/SeerrApi";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import { scaleSize } from "@/utils/scaleSize";

type CastMember = NonNullable<
  NonNullable<(MovieDetails | TvDetails)["credits"]>["cast"]
>[number];

export function TVSeerrCastRow({
  cast,
  seerrApi,
  onCastPress,
}: {
  cast: CastMember[];
  seerrApi: SeerrApi;
  onCastPress: (personId: number) => void;
}) {
  const { t } = useTranslation();
  const { padding, gaps } = useScaledTVSizes();
  const margin = padding.horizontal;
  return (
    <View {...TV_SNAP_ROW}>
      <TVSectionTitle>{t("seerr.cast")}</TVSectionTitle>
      <TVFocusRow>
        <FlatList
          horizontal
          data={cast}
          keyExtractor={(person) => String(person.id)}
          showsHorizontalScrollIndicator={false}
          style={[styles.list, { marginHorizontal: -margin }]}
          contentContainerStyle={{
            paddingHorizontal: margin,
            paddingVertical: scaleSize(14),
            gap: gaps.item,
          }}
          removeClippedSubviews={false}
          renderItem={({ item }) => (
            <TVPersonCard
              name={item.name}
              role={item.character}
              imageUrl={
                item.profilePath
                  ? seerrApi.imageProxy(item.profilePath, "w185")
                  : undefined
              }
              onPress={() => onCastPress(item.id)}
            />
          )}
        />
      </TVFocusRow>
    </View>
  );
}

const styles = StyleSheet.create({ list: { overflow: "visible" } });
