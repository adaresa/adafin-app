import type { FC, ReactNode } from "react";
import {
  type StyleProp,
  TVFocusGuideView,
  type ViewInstance,
  type ViewStyle,
} from "react-native";

/**
 * A row the remote comes into where it last left it, first at its start, and
 * leaves only up and down: at the end of a short row, right would otherwise
 * jump to a longer one near it.
 */
export const TVFocusRow: FC<{
  /** Where the focus comes in instead. */
  entrance?: ViewInstance | null;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}> = ({ entrance, style, children }) => (
  <TVFocusGuideView
    autoFocus
    trapFocusLeft
    trapFocusRight
    destinations={entrance ? [entrance] : undefined}
    style={style}
  >
    {children}
  </TVFocusGuideView>
);
