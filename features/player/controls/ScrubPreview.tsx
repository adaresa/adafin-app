import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { hairline, radii } from "@/design/space";
import { formatChapterTime } from "@/utils/chapters";
import { SCRUBBER } from "./constants";

export interface TrickplayTile {
  x: number;
  y: number;
  url: string;
}

export interface TrickplaySheet {
  aspectRatio?: number;
  data: { TileWidth?: number; TileHeight?: number };
}

/** The frame under the finger, its time and its chapter; without trickplay images, the time alone. */
export const ScrubPreview: FC<{
  positionMs: number;
  chapterName: string | null;
  tile: TrickplayTile | null;
  sheet: TrickplaySheet | null;
}> = ({ positionMs, chapterName, tile, sheet }) => {
  const width = SCRUBBER.PREVIEW_WIDTH;
  const height = width / (sheet?.aspectRatio || 16 / 9);

  return (
    <View style={styles.preview}>
      {tile && sheet ? (
        <View style={[styles.frame, { width, height }]}>
          <Image
            cachePolicy='memory-disk'
            source={{ uri: tile.url }}
            contentFit='fill'
            style={{
              width: width * (sheet.data.TileWidth ?? 1),
              height: height * (sheet.data.TileHeight ?? 1),
              transform: [
                { translateX: -tile.x * width },
                { translateY: -tile.y * height },
              ],
            }}
          />
          <View style={styles.edge} />
        </View>
      ) : null}
      <TideText
        variant='rowTitle'
        tabular
        maxFontSizeMultiplier={1.4}
        style={styles.time}
      >
        {formatChapterTime(positionMs)}
      </TideText>
      {chapterName ? (
        <TideText
          variant='caption'
          color='textBody'
          numberOfLines={1}
          maxFontSizeMultiplier={1.4}
        >
          {chapterName}
        </TideText>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  preview: { width: SCRUBBER.PREVIEW_WIDTH, alignItems: "center" },
  frame: {
    overflow: "hidden",
    borderRadius: radii.image,
    backgroundColor: tide.surface,
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.image,
    borderWidth: hairline.width,
    borderColor: tide.imageEdge,
  },
  time: { marginTop: 8, fontWeight: "600" },
});
