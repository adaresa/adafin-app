import type { Href } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { Chip } from "@/design/components/Chip";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, sizes } from "@/design/space";

export interface WatchLink {
  key: string;
  icon: TideIconName;
  label: string;
  href: Href;
}

export interface WatchLinksProps {
  links: readonly WatchLink[];
  onOpen: (href: Href) => void;
}

/** Watch's top: Favorites, Watchlists, Collections and Live TV, where there are any. */
export function WatchChips({ links, onOpen }: WatchLinksProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
    >
      {links.map((link) => (
        <Chip
          key={link.key}
          icon={link.icon}
          label={link.label}
          onPress={() => onOpen(link.href)}
        />
      ))}
    </ScrollView>
  );
}

/** The libraries without a shelf: music, home videos, playlists. */
export function WatchLibraries({ links, onOpen }: WatchLinksProps) {
  return (
    <View style={styles.list}>
      {links.map((link, index) => (
        <View key={link.key}>
          {index > 0 ? <View style={styles.hairline} /> : null}
          <Pressable
            onPress={() => onOpen(link.href)}
            style={({ pressed }) => [
              styles.libraryRow,
              pressed && styles.pressed,
            ]}
            accessibilityRole='button'
            accessibilityLabel={link.label}
          >
            <TideIcon name={link.icon} size={20} color={tide.text2} />
            <TideText variant='body' numberOfLines={2} style={styles.flex}>
              {link.label}
            </TideText>
            <TideIcon name='chevronRight' size={14} color={tide.text3} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: {
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
  },
  list: {
    marginHorizontal: layout.screenMargin,
    borderRadius: 14,
    backgroundColor: tide.surface,
    overflow: "hidden",
  },
  libraryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: sizes.minTarget + 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pressed: { backgroundColor: tide.surface2 },
  hairline: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: 46,
  },
});
