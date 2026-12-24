import { type ReactNode, useEffect, useState } from "react";
import {
  Platform,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import { Image } from "@/components/common/ServerImage";
import { admitImage, leaveImage } from "@/utils/media/admitImage";
import type { CardImage as CardImageModel } from "@/utils/media/cardModel";
import { tide } from "../colors";
import { duration } from "../motion";
import { aspect as aspects, hairline, radii } from "../space";
import { useReduceMotion } from "../useReduceMotion";
import { TideText } from "./TideText";

// In a browser the title stands where a poster has its own, and only where there is no picture:
// while one loads it would jump.
const WEB = Platform.OS === "web";
const INSET_BLUR_RADIUS = 18;
const INSET_DIM = "rgba(0, 0, 0, 0.22)";
const INSET_MARGIN = 10;

export interface CardImageProps {
  image: CardImageModel;
  placeholder?: string;
  radius?: number;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** The image's source once its request budget admits it (a manhwa cover waits for a bridge slot), and whether it failed. */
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
    // Once per address, and without a slot when it is on disk already.
    void admitImage(uri, headers, admit).finally(() => {
      if (!cancelled) setAdmitted(true);
    });
    return () => {
      cancelled = true;
      leaveImage(uri);
    };
    // admit and headers are rebuilt every render; uri and headersKey stand
    // for them.
  }, [uri, headersKey]);

  const source = uri && admitted ? { uri, headers } : undefined;
  return { source, failed, setFailed };
};

/** A card's artwork with a hairline inner edge. An `inset` image is a portrait cover drawn sharp on a blurred copy of itself. */
export function CardImage({
  image,
  placeholder,
  radius = radii.image,
  children,
  style,
}: CardImageProps) {
  const reduceMotion = useReduceMotion();
  const { source, failed, setFailed } = useAdmittedSource(image);
  const transition = reduceMotion ? 0 : duration.base;
  const showPlaceholder = failed || !(WEB ? image.uri : source);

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
            variant={WEB ? "barTitle" : "caption"}
            color={WEB ? "text2" : "text3"}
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
          // Chapter thumbnails are first pages: keep their top.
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
    alignItems: WEB ? "flex-start" : "center",
    justifyContent: WEB ? "flex-end" : "center",
    padding: WEB ? 12 : 8,
  },
  placeholderText: WEB
    ? ({
        // Smaller on a narrow window's cards. React Native's types know no CSS lengths.
        fontSize: "clamp(13px, 1.2vw, 17px)",
        lineHeight: "1.2em",
      } as unknown as TextStyle)
    : { textAlign: "center" },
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
