import { LinearGradient } from "expo-linear-gradient";
import type { FC } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide, withAlpha } from "@/design/colors";
import { aspect } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { TVArtworkButton } from "./TVArtworkButton";
import { TVText } from "./TVText";

export const TV_NAMED_CARD_COLUMNS = 3;

/** For a TVGrid of three across the page. */
export const useTVNamedCardWidth = () => {
  const { padding, gaps } = useScaledTVSizes();
  const { width } = useWindowDimensions();
  return Math.floor(
    (width - 2 * padding.horizontal - (TV_NAMED_CARD_COLUMNS - 1) * gaps.item) /
      TV_NAMED_CARD_COLUMNS,
  );
};

/** A library or a list: a picture of something in it, with its name on it. */
export const TVNamedCard: FC<{
  name: string;
  detail?: string;
  uri?: string | null;
  width: number;
  onPress: () => void;
}> = ({ name, detail, uri, width, onPress }) => (
  <TVArtworkButton
    width={width}
    aspectRatio={aspect.landscape}
    onPress={onPress}
    accessibilityLabel={[name, detail].filter(Boolean).join(", ")}
  >
    {uri ? (
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit='cover'
        cachePolicy='memory-disk'
      />
    ) : null}
    <LinearGradient
      colors={[withAlpha(tide.bg, 0), withAlpha(tide.bg, 0.9)]}
      locations={[0.35, 1]}
      style={StyleSheet.absoluteFill}
    />
    <View style={styles.words}>
      <TVText variant='heading' numberOfLines={1}>
        {name}
      </TVText>
      {detail ? (
        <TVText variant='caption' color='textBody' numberOfLines={1}>
          {detail}
        </TVText>
      ) : null}
    </View>
  </TVArtworkButton>
);

const styles = StyleSheet.create({
  words: {
    position: "absolute",
    left: scaleSize(28),
    right: scaleSize(28),
    bottom: scaleSize(22),
  },
});
