import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { MUSIC_ROW_ARTWORK } from "@/constants/Music";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { layout, sizes } from "@/design/space";
import { MusicArtwork, type MusicArtworkKind } from "./MusicArtwork";

/** From this text size a long name gets a second line. */
const TWO_LINE_SCALE = 1.2;

export interface MusicRowProps {
  title: string;
  detail?: string;
  kind: MusicArtworkKind;
  uri?: string | null;
  mosaic?: readonly string[];
  /** In place of the chevron. */
  trailing?: ReactNode;
  onPress: () => void;
  disabled?: boolean;
}

/** An artist or playlist in a list: its picture, name and what is in it. */
export function MusicRow({
  title,
  detail,
  kind,
  uri,
  mosaic,
  trailing,
  onPress,
  disabled,
}: MusicRowProps) {
  const { fontScale } = useWindowDimensions();
  const lines = fontScale >= TWO_LINE_SCALE ? 2 : 1;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      highlight={tide.surface}
      accessibilityRole='button'
      accessibilityLabel={[title, detail].filter(Boolean).join(", ")}
      style={styles.row}
    >
      <MusicArtwork
        size={MUSIC_ROW_ARTWORK}
        kind={kind}
        uri={uri}
        mosaic={mosaic}
      />
      <View style={styles.text}>
        <TideText variant='rowTitle' numberOfLines={lines}>
          {title}
        </TideText>
        {detail ? (
          <TideText
            variant='secondary'
            color='text2'
            numberOfLines={lines}
            tabular
            style={styles.detail}
          >
            {detail}
          </TideText>
        ) : null}
      </View>
      {trailing ?? (
        <TideIcon name='chevronRight' size={16} color={tide.text3} />
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 8,
    minHeight: sizes.minTarget,
  },
  text: { flex: 1, minWidth: 0 },
  detail: { marginTop: 2 },
});
