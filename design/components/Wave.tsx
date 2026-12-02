import Svg, { Path } from "react-native-svg";
import { tide } from "../colors";

/** The drawing's own box: two waves, 60 × 17. */
const VIEW_WIDTH = 60;
const VIEW_HEIGHT = 17;

export interface WaveProps {
  /** Drawn width; the height follows. */
  width?: number;
  color?: string;
}

/**
 * The brand motif (design brief §5.5): the logo's two waves as a 1.6 pt line,
 * the second one fainter. At most once per screen, never on artwork.
 */
export function Wave({ width = VIEW_WIDTH, color = tide.text3 }: WaveProps) {
  return (
    <Svg
      width={width}
      height={(width * VIEW_HEIGHT) / VIEW_WIDTH}
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      fill='none'
      stroke={color}
      strokeWidth={1.6}
      strokeLinecap='round'
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <Path d='M2 6c6-4 10-4 14 0s9 4 14 0 10-4 14 0 9 4 14 0' />
      <Path
        d='M2 12c6-4 10-4 14 0s9 4 14 0 10-4 14 0 9 4 14 0'
        opacity={0.55}
      />
    </Svg>
  );
}
