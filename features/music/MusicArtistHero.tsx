import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import {
  type LayoutChangeEvent,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Image } from "@/components/common/ServerImage";
import { tide, withAlpha } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { layout } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { MusicArtwork } from "./MusicArtwork";

/** A tablet's picture stops growing here. */
const MAX_HEIGHT = 440;
/** In landscape it leaves room for what is under it. */
const MAX_WINDOW_SHARE = 0.62;
const FALLBACK_SIZE = 132;

/** The picture's height, for its image request too. */
export const useArtistHeroHeight = () => {
  const { width, height } = useWindowDimensions();
  return Math.round(Math.min(width, MAX_HEIGHT, height * MAX_WINDOW_SHARE));
};

/** An artist's picture to the edges with the name on it, and what to do under it. */
export function MusicArtistHero({
  name,
  onTitleLayout,
  meta,
  uri,
  actions,
}: {
  name: string;
  /** Where the name is on the page, for the header to take over from. */
  onTitleLayout?: (event: LayoutChangeEvent) => void;
  meta: string;
  uri?: string | null;
  actions: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const height = useArtistHeroHeight();
  const reduceMotion = useReduceMotion();
  return (
    <View style={styles.hero}>
      <View
        style={
          uri
            ? { height, justifyContent: "flex-end" }
            : [styles.plain, { paddingTop: insets.top + 56 }]
        }
      >
        {uri ? (
          <>
            <Image
              source={{ uri }}
              style={StyleSheet.absoluteFill}
              contentFit='cover'
              // Faces are in the upper part.
              contentPosition='top'
              transition={reduceMotion ? 0 : duration.base}
              cachePolicy='memory-disk'
              accessibilityElementsHidden
              importantForAccessibility='no-hide-descendants'
            />
            <LinearGradient
              colors={[
                withAlpha(tide.bg, 0.45),
                withAlpha(tide.bg, 0),
                withAlpha(tide.bg, 0.72),
                tide.bg,
              ]}
              locations={[0, 0.3, 0.78, 1]}
              style={StyleSheet.absoluteFill}
            />
          </>
        ) : (
          <MusicArtwork size={FALLBACK_SIZE} kind='artist' />
        )}
        <TideText
          variant='largeTitle'
          accessibilityRole='header'
          onLayout={onTitleLayout}
          style={[styles.text, uri ? undefined : styles.centered]}
        >
          {name}
        </TideText>
        {meta ? (
          <TideText
            variant='secondary'
            color='text2'
            tabular
            style={[
              styles.text,
              uri ? styles.meta : [styles.centered, styles.plainMeta],
            ]}
          >
            {meta}
          </TideText>
        ) : null}
      </View>
      <View style={styles.actions}>{actions}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { paddingBottom: 4 },
  plain: { alignItems: "center", gap: 18 },
  text: { paddingHorizontal: layout.screenMargin },
  meta: { marginTop: 6 },
  // Against the gap that sets the picture apart.
  plainMeta: { marginTop: -12 },
  centered: { textAlign: "center" },
  actions: { marginTop: 18 },
});
