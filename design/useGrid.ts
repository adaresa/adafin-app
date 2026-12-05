import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  GRID_LARGE_TEXT_SCALE,
  GRID_MIN_CELL,
  GRID_MIN_CELL_LARGE_TEXT,
} from "@/constants/Watch";
import { layout } from "./space";

/**
 * As many cells as fit at the narrowest cell, at least two. Each cell takes
 * its width from here: a cell sized by its image grew past the screen.
 */
const gridLayout = (
  contentWidth: number,
  fontScale: number,
  gap: number = layout.cardGap,
): { columns: number; cellWidth: number } => {
  const minCell =
    fontScale >= GRID_LARGE_TEXT_SCALE
      ? GRID_MIN_CELL_LARGE_TEXT
      : GRID_MIN_CELL;
  const columns = Math.max(
    2,
    Math.floor((contentWidth + gap) / (minCell + gap)),
  );
  const cellWidth = Math.floor((contentWidth - gap * (columns - 1)) / columns);
  return { columns, cellWidth };
};

export const useGridLayout = (gap: number = layout.cardGap) => {
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const contentWidth =
    windowWidth - insets.left - insets.right - layout.screenMargin * 2;
  return { ...gridLayout(contentWidth, fontScale, gap), gap };
};
