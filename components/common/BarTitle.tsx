import { TideText } from "@/design/components/TideText";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";

/**
 * A page's name in its bar, in the serif. Drawn here because iOS doesn't know
 * the system serif by the name a navigation title takes.
 */
export const barTitleOptions = {
  headerTitle: ({ children }: { children: string }) => (
    <TideText
      variant='barTitle'
      numberOfLines={1}
      maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
      accessibilityRole='header'
    >
      {children}
    </TideText>
  ),
};
