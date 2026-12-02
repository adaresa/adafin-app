import { Text, type TextProps } from "react-native";
import { type TideColor, tide } from "../colors";
import { type TypeStyle, tabularNums, type } from "../type";

export interface TideTextProps extends TextProps {
  /** A step of the type scale; body by default. */
  variant?: TypeStyle;
  /** A colour token; text by default. */
  color?: TideColor;
  /** Tabular figures, for progress, sizes and page counters. */
  tabular?: boolean;
}

/**
 * Text in Tide's type and colour. Unlike upstream's `Text`, which turns
 * font scaling off, this follows Dynamic Type.
 */
export function TideText({
  variant = "body",
  color = "text",
  tabular,
  style,
  ...props
}: TideTextProps) {
  return (
    <Text
      style={[
        type[variant],
        { color: tide[color] },
        tabular && tabularNums,
        style,
      ]}
      {...props}
    />
  );
}
