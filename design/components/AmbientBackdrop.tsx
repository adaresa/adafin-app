import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import type { CardImage } from "@/adafin/media/cardModel";
import { Image } from "@/components/common/ServerImage";
import { tide, withAlpha } from "../colors";

/** How far the artwork is blurred and how much of it shows. */
const AMBIENT_BLUR = 60;
const AMBIENT_OPACITY = 0.55;
/** The share of the screen the wash covers before it fades into bg. */
const AMBIENT_HEIGHT = "70%";

/**
 * A heavily blurred wash of artwork behind a glass screen (Downloads): the
 * colour comes from the content, as Tide asks, and gives the glass something
 * to blur. Fades into the page; plain bg when there is no artwork.
 */
export function AmbientBackdrop({ image }: { image?: CardImage }) {
  return (
    <View style={styles.page} pointerEvents='none'>
      {image?.uri ? (
        <View style={styles.wash}>
          <Image
            source={{ uri: image.uri, headers: image.headers }}
            style={[StyleSheet.absoluteFill, { opacity: AMBIENT_OPACITY }]}
            contentFit='cover'
            blurRadius={AMBIENT_BLUR}
            cachePolicy='memory-disk'
          />
          <LinearGradient
            colors={[withAlpha(tide.bg, 0.2), withAlpha(tide.bg, 0.6), tide.bg]}
            locations={[0, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { ...StyleSheet.absoluteFill, backgroundColor: tide.bg },
  wash: { height: AMBIENT_HEIGHT, overflow: "hidden" },
});
