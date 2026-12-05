import { Text, type TextProps } from "react-native";
import { type TideColor, tide } from "../colors";
import { type TypeStyle, tabularNums, type } from "../type";

export interface TideTextProps extends TextProps {
  variant?: TypeStyle;
  color?: TideColor;
  tabular?: boolean;
}

/** Text in Tide's type and colour; unlike `Text`, it follows Dynamic Type. */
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
