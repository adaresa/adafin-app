import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { type ReactElement, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, StyleSheet, View } from "react-native";
import { MUSIC_SECTION_TRACKS } from "@/constants/Music";
import { SectionHeader } from "@/design/components/SectionHeader";
import { layout } from "@/design/space";
import { MusicTrackItem } from "./MusicTrackItem";

const itemKey = (item: BaseItemDto, index: number) => item.Id ?? String(index);
// Module-level: a separator made per render remounts.
const Gap = () => <View style={styles.gap} />;

/** A titled row of covers. */
export function MusicShelf({
  title,
  items,
  renderItem,
  first,
}: {
  title: string;
  items: BaseItemDto[];
  renderItem: (item: BaseItemDto) => ReactElement;
  first?: boolean;
}) {
  return (
    <View>
      <SectionHeader title={title} first={first} />
      <FlatList
        horizontal
        data={items}
        keyExtractor={itemKey}
        renderItem={({ item }) => renderItem(item)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shelf}
        ItemSeparatorComponent={Gap}
        initialNumToRender={4}
      />
    </View>
  );
}

/** A titled list of songs: the first few, and the rest on request. */
export function MusicTrackSection({
  title,
  tracks,
  onOptionsPress,
  first,
}: {
  title: string;
  tracks: BaseItemDto[];
  onOptionsPress: (track: BaseItemDto) => void;
  first?: boolean;
}) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const more = tracks.length > MUSIC_SECTION_TRACKS;
  return (
    <View>
      <SectionHeader
        title={title}
        first={first}
        onSeeAll={more ? () => setAll((value) => !value) : undefined}
        actionLabel={
          all
            ? t("item_card.show_less")
            : t("adafin.search.show_all", { count: tracks.length })
        }
        actionIcon={null}
      />
      {(all ? tracks : tracks.slice(0, MUSIC_SECTION_TRACKS)).map(
        (track, index) => (
          <MusicTrackItem
            key={itemKey(track, index)}
            track={track}
            queue={tracks}
            onOptionsPress={onOptionsPress}
          />
        ),
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shelf: { paddingHorizontal: layout.screenMargin },
  gap: { width: layout.landscapeGap },
});
