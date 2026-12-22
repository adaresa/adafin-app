import { FlashList } from "@shopify/flash-list";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { SectionHeader } from "@/design/components/SectionHeader";
import { layout } from "@/design/space";
import PersonPoster from "@/features/seerr/PersonPoster";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";

const Gap = () => <View style={styles.gap} />;

export default function Cast({
  details,
}: {
  details?: MovieDetails | TvDetails;
}) {
  const { t } = useTranslation();
  const cast = details?.credits?.cast;
  if (!cast?.length) return null;
  return (
    <View>
      <SectionHeader title={t("seerr.cast")} />
      <FlashList
        horizontal
        showsHorizontalScrollIndicator={false}
        data={cast}
        ItemSeparatorComponent={Gap}
        // One person can play two parts.
        keyExtractor={(person, index) => `${person.id}-${index}`}
        contentContainerStyle={styles.row}
        renderItem={({ item }) => (
          <PersonPoster
            id={item.id.toString()}
            posterPath={item.profilePath}
            name={item.name}
            subName={item.character}
          />
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { width: layout.cardGap },
  row: { paddingHorizontal: layout.screenMargin },
});
