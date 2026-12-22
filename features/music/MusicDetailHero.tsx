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
import { MUSIC_DETAIL_COVER_RATIO } from "@/constants/Music";
import { tide, withAlpha } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { elevation, layout, radii, sizes } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { squareArtworkSide } from "@/utils/artworkSize";
import { MusicArtwork, type MusicArtworkKind } from "./MusicArtwork";

/** The toolbar's height under the status bar. */
const HEADER_HEIGHT = 48;
const WASH_BLUR = 50;
const WASH_OPACITY = 0.5;

/** The cover's side on an album's or playlist's page, for its image request too. */
export const useDetailCoverSize = () =>
  Math.round(
    squareArtworkSide(useWindowDimensions(), {
      ratio: MUSIC_DETAIL_COVER_RATIO,
    }),
  );

export interface MusicDetailHeroProps {
  kind: Extract<MusicArtworkKind, "album" | "playlist">;
  eyebrow: string;
  title: string;
  /** Where the title is on the page, for the header to take over from. */
  onTitleLayout?: (event: LayoutChangeEvent) => void;
  /** Under the title; pressed, it opens the artist. */
  artist?: string;
  onArtistPress?: () => void;
  meta: string;
  uri?: string | null;
  mosaic?: readonly string[];
  /** Play, Shuffle and Download. */
  actions: ReactNode;
}

/** The top of an album or playlist: its cover in the light of its own colours, and what to do with it. */
export function MusicDetailHero({
  kind,
  eyebrow,
  title,
  onTitleLayout,
  artist,
  onArtistPress,
  meta,
  uri,
  mosaic,
  actions,
}: MusicDetailHeroProps) {
  const insets = useSafeAreaInsets();
  const size = useDetailCoverSize();
  const reduceMotion = useReduceMotion();
  const wash = uri ?? mosaic?.[0];
  return (
    <View style={[styles.hero, { paddingTop: insets.top + HEADER_HEIGHT + 8 }]}>
      <View style={styles.wash} pointerEvents='none'>
        {wash ? (
          <Image
            source={{ uri: wash }}
            style={[StyleSheet.absoluteFill, { opacity: WASH_OPACITY }]}
            contentFit='cover'
            blurRadius={WASH_BLUR}
            transition={reduceMotion ? 0 : duration.base}
            cachePolicy='memory-disk'
          />
        ) : null}
        <LinearGradient
          colors={[withAlpha(tide.bg, 0.4), withAlpha(tide.bg, 0.6), tide.bg]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>
      <View style={[styles.cover, elevation.overlap]}>
        <MusicArtwork
          size={size}
          kind={kind}
          uri={uri}
          mosaic={mosaic}
          radius={radii.group}
        />
      </View>
      <TideText variant='eyebrow' color='text2' style={styles.eyebrow}>
        {eyebrow}
      </TideText>
      <TideText
        variant='detailTitle'
        accessibilityRole='header'
        onLayout={onTitleLayout}
        style={styles.title}
      >
        {title}
      </TideText>
      {artist ? (
        <PressableScale
          onPress={onArtistPress}
          disabled={!onArtistPress}
          accessibilityRole={onArtistPress ? "button" : "text"}
          accessibilityLabel={artist}
          style={styles.artist}
        >
          <TideText variant='body' color='textBody' style={styles.centered}>
            {artist}
          </TideText>
          {onArtistPress ? (
            <TideIcon name='chevronRight' size={14} color={tide.text2} />
          ) : null}
        </PressableScale>
      ) : null}
      {meta ? (
        <TideText
          variant='secondary'
          color='text2'
          tabular
          style={artist ? styles.metaUnderArtist : styles.meta}
        >
          {meta}
        </TideText>
      ) : null}
      <View style={styles.actions}>{actions}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", paddingBottom: 14 },
  wash: { ...StyleSheet.absoluteFill, bottom: 60, overflow: "hidden" },
  cover: { borderRadius: radii.group, backgroundColor: tide.surface },
  eyebrow: { marginTop: 22 },
  title: {
    marginTop: 7,
    textAlign: "center",
    paddingHorizontal: layout.screenMargin,
  },
  artist: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: sizes.minTarget,
    paddingHorizontal: layout.screenMargin,
  },
  centered: { textAlign: "center", flexShrink: 1 },
  meta: { marginTop: 8 },
  metaUnderArtist: { marginTop: -4 },
  actions: { alignSelf: "stretch", marginTop: 20 },
});
