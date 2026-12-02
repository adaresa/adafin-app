import { Image as ExpoImage } from "expo-image";
import { type ReactNode, useEffect, useState } from "react";
import { type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import type { CardImage as CardImageModel } from "@/adafin/media/cardModel";
import { Image } from "@/components/common/ServerImage";
import { tide } from "../colors";
import { duration } from "../motion";
import { aspect as aspects, hairline, radii } from "../space";
import { TideText } from "./TideText";

/** How far a chapter's blurred cover is blurred and dimmed. */
const INSET_BLUR_RADIUS = 18;
const INSET_DIM = "rgba(0, 0, 0, 0.22)";
/** The inset cover's margin inside the landscape box. */
const INSET_MARGIN = 10;

export interface CardImageProps {
  image: CardImageModel;
  /** What stands in while there is no picture (the title, as on the web). */
  placeholder?: string;
  /** Corner radius; images are 9 by default. */
  radius?: number;
  /** Badges, the downloaded check, the progress bar: drawn over the image. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * The image's source once its request budget admits it (a manhwa cover waits
 * for a slot of the bridge's `maxConcurrentRequests`), and whether it failed.
 * Shared by the cards and the featured hero.
 */
export const useAdmittedSource = (image: CardImageModel) => {
  const { uri, headers, admit } = image;
  const [admitted, setAdmitted] = useState(!admit);
  const [failed, setFailed] = useState(false);
  // A new session brings new headers for the same cover.
  const headersKey = headers ? Object.values(headers).join("|") : "";

  useEffect(() => {
    setFailed(false);
    if (!uri || !admit) {
      setAdmitted(true);
      return;
    }
    setAdmitted(false);
    let cancelled = false;
    // Prefetch is used for its place in the queue: a miss still lets the
    // image try on its own, so a picture never depends on the prefetch.
    admit(() =>
      ExpoImage.prefetch(uri, { cachePolicy: "disk", headers }).catch(
        () => false,
      ),
    ).finally(() => {
      if (!cancelled) setAdmitted(true);
    });
    return () => {
      cancelled = true;
    };
    // admit and headers are rebuilt every render; uri and headersKey stand
    // for them.
  }, [uri, headersKey]);

  const source = uri && admitted ? { uri, headers } : undefined;
  return { source, failed, setFailed };
};

/**
 * A card's artwork (design brief §4.2): the image at its aspect, cropped,
 * with a hairline inner edge so dark art keeps its shape. An `inset` image
 * is a portrait cover drawn sharp on a blurred copy of itself. An image with
 * a request budget waits for its slot before its first load.
 */
export function CardImage({
  image,
  placeholder,
  radius = radii.image,
  children,
  style,
}: CardImageProps) {
  const reduceMotion = useReducedMotion();
  const { source, failed, setFailed } = useAdmittedSource(image);
  const transition = reduceMotion ? 0 : duration.base;
  const showPlaceholder = !source || failed;

  return (
    <View
      style={[
        styles.box,
        { aspectRatio: image.aspect, borderRadius: radius },
        style,
      ]}
    >
      {showPlaceholder && placeholder ? (
        <View style={styles.placeholder}>
          <TideText
            variant='caption'
            color='text3'
            numberOfLines={3}
            style={styles.placeholderText}
          >
            {placeholder}
          </TideText>
        </View>
      ) : null}
      {source && image.fit === "inset" ? (
        <>
          <Image
            source={source}
            style={StyleSheet.absoluteFill}
            contentFit='cover'
            blurRadius={INSET_BLUR_RADIUS}
            transition={transition}
            cachePolicy='memory-disk'
            onError={() => setFailed(true)}
          />
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: INSET_DIM }]}
          />
          <View style={styles.inset}>
            <Image
              source={source}
              placeholder={
                image.blurhash ? { blurhash: image.blurhash } : undefined
              }
              style={StyleSheet.absoluteFill}
              contentFit='cover'
              transition={transition}
              cachePolicy='memory-disk'
            />
          </View>
        </>
      ) : source ? (
        <Image
          source={source}
          placeholder={
            image.blurhash ? { blurhash: image.blurhash } : undefined
          }
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          // Chapter thumbnails are first pages: keep their top (brief §4.2).
          contentPosition={image.aspect > 1 ? "top" : "center"}
          transition={transition}
          cachePolicy='memory-disk'
          onError={() => setFailed(true)}
        />
      ) : null}
      <View
        pointerEvents='none'
        style={[styles.edge, { borderRadius: radius }]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    width: "100%",
    overflow: "hidden",
    backgroundColor: tide.surface,
  },
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  placeholderText: { textAlign: "center" },
  inset: {
    position: "absolute",
    left: INSET_MARGIN,
    top: INSET_MARGIN,
    bottom: INSET_MARGIN,
    aspectRatio: aspects.poster,
    borderRadius: radii.inset,
    overflow: "hidden",
    backgroundColor: tide.surface2,
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderWidth: hairline.width,
    borderColor: tide.imageEdge,
  },
});
