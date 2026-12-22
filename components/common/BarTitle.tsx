import { Text } from "react-native";
import { tide } from "@/design/colors";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "@/design/type";

/**
 * A page's name in its bar, in the serif. Drawn here because iOS doesn't know
 * the system serif by the name a navigation title takes.
 */
export const barTitleOptions = {
  headerTitle: ({ children }: { children: string }) => (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
      accessibilityRole='header'
      style={[type.barTitle, { color: tide.text }]}
    >
      {children}
    </Text>
  ),
};
