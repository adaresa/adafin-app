import { ScrollView, View } from "react-native";
import { TVTrackCard } from "@/features/player/SubtitleModalCards";
import { styles } from "./styles";
import type { TVSubtitleSheet } from "./useTVSubtitleSheet";

/** The subtitle tracks, the current one focused first. */
export function SubtitleTracksTab({ sheet }: { sheet: TVSubtitleSheet }) {
  const {
    trackOptions,
    initialSelectedTrackIndex,
    firstTrackRef,
    handleTrackSelect,
  } = sheet;
  return (
    <View style={styles.section}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tracksScroll}
        contentContainerStyle={styles.tracksScrollContent}
      >
        {trackOptions.map((option, index) => (
          <TVTrackCard
            key={option.value}
            ref={
              index === initialSelectedTrackIndex ? firstTrackRef : undefined
            }
            label={option.label}
            sublabel={option.sublabel}
            selected={option.selected}
            hasTVPreferredFocus={index === initialSelectedTrackIndex}
            onPress={() => handleTrackSelect(option)}
          />
        ))}
      </ScrollView>
    </View>
  );
}
