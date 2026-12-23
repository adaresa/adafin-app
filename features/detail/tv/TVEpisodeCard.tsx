import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { scaleSize } from "@/utils/scaleSize";

export const TV_EPISODE_WIDTH = scaleSize(440);
export const TV_EPISODE_GAP = scaleSize(28);

/** A card with what its episode is about under it. */
export function TVEpisodeCard({
  overview,
  children,
}: {
  overview?: string | null;
  children: ReactNode;
}) {
  const typography = useScaledTVTypography();
  return (
    <View style={styles.card}>
      {children}
      {overview ? (
        <TVText
          variant='caption'
          color='text2'
          numberOfLines={3}
          style={[
            styles.overview,
            { lineHeight: Math.round(typography.callout * 1.35) },
          ]}
        >
          {overview}
        </TVText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: TV_EPISODE_WIDTH },
  overview: { marginTop: scaleSize(8) },
});
