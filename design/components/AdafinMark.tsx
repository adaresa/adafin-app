import Svg, { Path } from "react-native-svg";
import { tide } from "../colors";

/**
 * The Adafin mark (the shark fin shaped like an A), the same path as
 * `assets/images/adafin-mark.svg`, drawn as a vector so it can take any
 * colour: white over the featured hero, purple elsewhere.
 */
const MARK_PATH =
  "M287.8,50.1c26.7,-1.4 74.2,13.3 98.4,24.8c138.6,65.5 259.5,218.9 312,360l19.3,44.4l125.4,225.6c24.7,45 48.1,89.8 74.2,133.9c-28.9,12.8 -64.2,19.2 -95.6,20.3c-37.6,1.4 -75.2,-2.6 -111.7,-11.9c-29.1,-7.5 -50.6,-17.2 -78.5,-26.6c-44.4,-15.2 -91.2,-22.5 -138.1,-21.6c-40.3,1.3 -80.1,8.3 -118.4,21c-18.3,6.1 -36.2,14 -54.9,19.9c-68.7,21.7 -138.4,27.2 -208.3,7.8c-8.6,-3 -14.6,-5.5 -22.9,-9.2c6.8,-13.8 16.7,-30.1 24.3,-43.9c15,-27.9 30.1,-55.6 45.5,-83.2l127.8,-231.9h-0.1l18.6,-44.4c11.1,-37.5 21.1,-81.3 24.2,-123.6l59.6,-33.8l-60.1,-21.2c0,-0.2 0,-0.5 -0.1,-0.7c-4.5,-40.6 -23,-84.4 -39.8,-121.4c-9.8,-21.5 -22.9,-47.8 -20.2,-72.1c0.7,-5.7 14.2,-10.5 19.2,-12.1zM370,654.6c-3.2,5.7 -3.1,12.7 0.2,18.4c3.3,5.6 9.4,9.1 15.9,9.1l232,-0.1c6.5,0 12.6,-3.5 15.9,-9.1c3.3,-5.6 3.4,-12.6 0.3,-18.3l-115.4,-209.6c-3.2,-5.9 -9.4,-9.6 -16.2,-9.6c-6.7,0 -12.9,3.6 -16.2,9.5zM309.9,890.7c19.9,-5.8 41.9,-14.1 61.2,-20.8c87.1,-30.3 175.4,-30.3 262.6,-0.1c23.5,8.1 49.1,16.5 73.1,23.7c59.3,16.7 143.3,17.7 203.4,3.8c6.3,-1.9 13.1,-3.6 19.5,-5.2l-3.6,2.4c-3.6,2.4 -7.7,4 -11.6,5.7c-4.3,1.9 -8.6,3.7 -12.9,5.4c-79.6,31.7 -160.4,30.5 -242,7.4c-16.6,-4.8 -33,-10.8 -49.6,-15.5c-68.2,-19.4 -139.9,-20.6 -208.3,-1.8c-19.3,5.3 -38.3,12.5 -57.6,18.1c-85.6,25.5 -177.5,19.9 -259.3,-16c-4.8,-1.5 -9.9,-4.4 -14.5,-6.6c6,1.1 10.9,2.3 16.7,3.6c68.6,19 154.5,15.6 222.9,-4.2z";

export interface AdafinMarkProps {
  size?: number;
  color?: string;
  /** Read by VoiceOver; the mark is decorative without it. */
  accessibilityLabel?: string;
}

export function AdafinMark({
  size = 30,
  color = tide.accent,
  accessibilityLabel,
}: AdafinMarkProps) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox='0 0 1000 1000'
      accessible={Boolean(accessibilityLabel)}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityLabel ? "image" : undefined}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={
        accessibilityLabel ? "yes" : "no-hide-descendants"
      }
    >
      <Path fill={color} fillRule='nonzero' d={MARK_PATH} />
    </Svg>
  );
}
