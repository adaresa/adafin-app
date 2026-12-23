import type React from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVArtworkButton } from "@/components/tv/TVArtworkButton";
import { TVText } from "@/components/tv/TVText";
import { tide, withAlpha } from "@/design/colors";
import { aspect } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";

const WIDTH = scaleSize(340);

/** A genre with its name over a picture, or a studio's or network's logo. */
export const TVSeerrSlideCard: React.FC<{
  name: string;
  imageUrl?: string;
  logo?: boolean;
  onPress: () => void;
}> = ({ name, imageUrl, logo = false, onPress }) => (
  <TVArtworkButton
    width={WIDTH}
    aspectRatio={aspect.landscape}
    onPress={onPress}
    accessibilityLabel={name}
  >
    <View style={styles.tile}>
      <Image
        source={imageUrl ? { uri: imageUrl } : null}
        cachePolicy='memory-disk'
        contentFit={logo ? "contain" : "cover"}
        style={logo ? styles.logo : StyleSheet.absoluteFill}
        accessible={false}
      />
      {logo ? null : (
        <>
          <View style={styles.scrim} />
          <TVText variant='heading' numberOfLines={2} style={styles.name}>
            {name}
          </TVText>
        </>
      )}
    </View>
  </TVArtworkButton>
);

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: scaleSize(20),
    backgroundColor: tide.surface2,
  },
  logo: { width: "74%", height: "52%" },
  // The duotone keeps the art bright; the name needs it a step darker.
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: withAlpha(tide.reader, 0.28),
  },
  name: {
    textAlign: "center",
    textShadowColor: withAlpha(tide.reader, 0.6),
    textShadowRadius: scaleSize(12),
    textShadowOffset: { width: 0, height: 1 },
  },
});
