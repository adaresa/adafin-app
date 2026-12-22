import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { MusicArtwork, type MusicArtworkKind } from "./MusicArtwork";

export interface MusicTileProps {
  kind: MusicArtworkKind;
  width: number;
  title: string;
  detail?: string;
  uri?: string | null;
  /** Drawn over the cover: the bars of the song that plays. */
  overlay?: ReactNode;
  /** The name in accent: the song that plays. */
  playing?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** The name and detail without it. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/** A square cover with its name and artist, the music version of a poster card. */
export function MusicTile({
  kind,
  width,
  title,
  detail,
  uri,
  overlay,
  playing,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
}: MusicTileProps) {
  const { fontScale } = useWindowDimensions();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole='button'
      accessibilityLabel={
        accessibilityLabel ?? [title, detail].filter(Boolean).join(", ")
      }
      accessibilityHint={accessibilityHint}
      accessibilityState={playing ? { selected: true } : undefined}
      style={{ width }}
    >
      <View>
        <MusicArtwork size={width} kind={kind} uri={uri} />
        {overlay}
      </View>
      <TideText
        variant='cardTitle'
        color={playing ? "accentText" : "text"}
        numberOfLines={fontScale > 1 ? 2 : 1}
        style={styles.title}
      >
        {title}
      </TideText>
      {detail ? (
        <TideText
          variant='caption'
          color='text2'
          numberOfLines={1}
          style={styles.detail}
        >
          {detail}
        </TideText>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: 8 },
  detail: { marginTop: 2 },
});
