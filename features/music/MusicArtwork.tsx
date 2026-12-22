import { onlineManager } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { MUSIC_MOSAIC_TILES } from "@/constants/Music";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { duration } from "@/design/motion";
import { hairline, radii } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { ArtworkImage } from "@/features/music/ArtworkImage";

export type MusicArtworkKind = "track" | "album" | "artist" | "playlist";

const FALLBACK_ICON: Record<MusicArtworkKind, TideIconName> = {
  track: "music",
  album: "album",
  artist: "person",
  playlist: "queue",
};
/** The fallback's glyph, as a share of the artwork. */
const ICON_SHARE = 0.34;

export interface MusicArtworkProps {
  size: number;
  kind: MusicArtworkKind;
  uri?: string | null;
  /** The same cover, small and already loaded: drawn until the large one arrives. */
  previewUri?: string | null;
  /** A playlist without a picture shows its first albums' covers instead. */
  mosaic?: readonly string[];
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

/** Square cover art (round for an artist), with a drawn stand-in when there is none. */
export function MusicArtwork({
  size,
  kind,
  uri,
  previewUri,
  mosaic,
  radius = radii.image,
  style,
}: MusicArtworkProps) {
  const reduceMotion = useReduceMotion();
  // Offline, a cover that was never seen does not load.
  const [failed, setFailed] = useState<string>();
  const missing = !uri || failed === uri;
  useEffect(() => {
    if (!failed) return;
    return onlineManager.subscribe((online) => {
      if (online) setFailed(undefined);
    });
  }, [failed]);
  const transition = reduceMotion ? 0 : duration.base;
  const shape = {
    width: size,
    height: size,
    borderRadius: kind === "artist" ? size / 2 : radius,
  };
  const tiles = !uri && mosaic && mosaic.length >= MUSIC_MOSAIC_TILES;
  return (
    <View
      style={[styles.box, shape, style]}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      {!missing || tiles ? null : (
        <LinearGradient
          colors={[tide.surface3, tide.surface]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fallback}
        >
          <TideIcon
            name={FALLBACK_ICON[kind]}
            size={Math.round(size * ICON_SHARE)}
            color={tide.text3}
          />
        </LinearGradient>
      )}
      {previewUri ? (
        <ArtworkImage
          source={{ uri: previewUri }}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          cachePolicy='memory-disk'
        />
      ) : null}
      {uri && !missing ? (
        <ArtworkImage
          source={{ uri }}
          onError={() => setFailed(uri)}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          transition={transition}
          cachePolicy='memory-disk'
        />
      ) : tiles ? (
        <View style={styles.mosaic}>
          {mosaic.slice(0, MUSIC_MOSAIC_TILES).map((tile) => (
            <ArtworkImage
              key={tile}
              source={{ uri: tile }}
              style={styles.tile}
              contentFit='cover'
              transition={transition}
              cachePolicy='memory-disk'
            />
          ))}
        </View>
      ) : null}
      <View
        pointerEvents='none'
        style={[styles.edge, { borderRadius: shape.borderRadius }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: "hidden", backgroundColor: tide.surface },
  fallback: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  mosaic: { flex: 1, flexDirection: "row", flexWrap: "wrap" },
  tile: { width: "50%", height: "50%" },
  edge: {
    ...StyleSheet.absoluteFill,
    borderWidth: hairline.width,
    borderColor: tide.imageEdge,
  },
});
