/** Chapter ticks over a progress slider; pointerEvents none so the slider gets touches. */

import { memo, useState } from "react";
import { type LayoutChangeEvent, PixelRatio, View } from "react-native";
import type { ChapterMarker } from "@/utils/chapters";

interface ChapterTicksProps {
  markers: ChapterMarker[];
  color?: string;
  /** A little under the slider track. */
  height?: number;
  /** Whole px, to avoid sub-pixel anti-aliasing. */
  width?: number;
}

function ChapterTicksComponent({
  markers,
  // Visible over both the filled and the unfilled track.
  color = "rgba(0,0,0,0.55)",
  height = 14,
  width = 2,
}: ChapterTicksProps) {
  const [sliderWidth, setSliderWidth] = useState(0);

  const handleLayout = (e: LayoutChangeEvent) => {
    setSliderWidth(e.nativeEvent.layout.width);
  };

  if (markers.length <= 1) return null;

  return (
    <View
      pointerEvents='none'
      onLayout={handleLayout}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        overflow: "visible",
      }}
    >
      {sliderWidth > 0 &&
        markers
          // The 0ms marker overlaps the slider start.
          .filter((marker) => marker.positionMs > 0)
          .map((marker, index) => {
            // Snap position and width to the physical pixel grid: Android draws fractional
            // ticks at different thicknesses.
            const centerDp = (marker.percent / 100) * sliderWidth;
            const left = PixelRatio.roundToNearestPixel(centerDp - width / 2);
            const snappedWidth = PixelRatio.roundToNearestPixel(width);
            return (
              <View
                key={`${marker.positionMs}-${index}`}
                style={{
                  position: "absolute",
                  left,
                  top: "50%",
                  marginTop: -height / 2,
                  height,
                  width: snappedWidth,
                  backgroundColor: color,
                }}
              />
            );
          })}
    </View>
  );
}

export const ChapterTicks = memo(ChapterTicksComponent);
