import Svg, { Circle, Path, Rect } from "react-native-svg";

export type TabBarGlyph = "home" | "watch" | "read" | "downloads" | "search";

interface TabBarIconProps {
  glyph: TabBarGlyph;
  /** Filled, as iOS draws the selected tab's symbol. */
  filled: boolean;
  color: string;
  /** Knocks the door and arrow out of a filled glyph. */
  knockout: string;
  size: number;
}

const STROKE = 1.75;

/**
 * The Android bar's glyphs, drawn for it on a 24-unit grid in the spirit of
 * iOS's tab symbols (outline at rest, filled when selected), so both bars read
 * the same. Material Symbols can't fill on demand through expo-symbols.
 */
export function TabBarIcon({
  glyph,
  filled,
  color,
  knockout,
  size,
}: TabBarIconProps) {
  const line = {
    stroke: color,
    strokeWidth: STROKE,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    fill: "none",
  };
  return (
    <Svg width={size} height={size} viewBox='0 0 24 24'>
      {glyph === "home" ? (
        filled ? (
          <>
            <Path
              d='M5.6 10.6 12 5.1l6.4 5.5V19a1.6 1.6 0 0 1-1.6 1.6h-2.9v-4.9a.9.9 0 0 0-.9-.9h-2a.9.9 0 0 0-.9.9v4.9H7.2A1.6 1.6 0 0 1 5.6 19Z'
              fill={color}
            />
            <Path d='M2.9 11.6 12 3.8l9.1 7.8' {...line} strokeWidth={2.1} />
          </>
        ) : (
          <>
            <Path d='M2.9 11.6 12 3.8l9.1 7.8' {...line} />
            <Path
              d='M5.8 9.9V19a1.4 1.4 0 0 0 1.4 1.4h9.6a1.4 1.4 0 0 0 1.4-1.4V9.9'
              {...line}
            />
            <Path
              d='M10 20.4v-4.5a.7.7 0 0 1 .7-.7h2.6a.7.7 0 0 1 .7.7v4.5'
              {...line}
            />
          </>
        )
      ) : glyph === "watch" ? (
        <>
          <Rect
            x={2.6}
            y={4.4}
            width={18.8}
            height={12.6}
            rx={2.2}
            {...(filled ? { fill: color } : line)}
          />
          <Path d='M8.2 20.3h7.6' {...line} />
        </>
      ) : glyph === "read" ? (
        filled ? (
          <>
            <Path
              d='M11.1 6.6C9.3 5.3 6.7 4.8 3.4 5a.9.9 0 0 0-.8.9v11.6c0 .5.4.9.9.9 3.1-.1 5.6.4 7.6 1.6Z'
              fill={color}
            />
            <Path
              d='M12.9 6.6c1.8-1.3 4.4-1.8 7.7-1.6.5 0 .8.4.8.9v11.6c0 .5-.4.9-.9.9-3.1-.1-5.6.4-7.6 1.6Z'
              fill={color}
            />
          </>
        ) : (
          <Path
            d='M12 6.9C10.1 5.4 7.3 4.8 3.4 5v12.6c3.7-.1 6.6.5 8.6 2 2-1.5 4.9-2.1 8.6-2V5c-3.9-.2-6.7.4-8.6 1.9Zm0 0v12.6'
            {...line}
          />
        )
      ) : glyph === "downloads" ? (
        <>
          <Circle
            cx={12}
            cy={12}
            r={8.9}
            {...(filled ? { fill: color } : line)}
          />
          <Path
            d='M12 7.4v8.4m-3.6-3.7L12 15.8l3.6-3.7'
            {...line}
            stroke={filled ? knockout : color}
            strokeWidth={filled ? 2 : STROKE}
          />
        </>
      ) : (
        <>
          <Circle cx={10.4} cy={10.4} r={6.6} {...line} strokeWidth={2.1} />
          <Path d='m15.3 15.3 5.2 5.2' {...line} strokeWidth={2.3} />
        </>
      )}
    </Svg>
  );
}
