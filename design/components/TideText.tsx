import { Text, type TextProps } from "react-native";
import { type TideColor, tide } from "../colors";
import { fontFamily, type TypeStyle, tabularNums, type } from "../type";
import { useSerifLine } from "../useSerifLine";

export interface TideTextProps extends TextProps {
  variant?: TypeStyle;
  color?: TideColor;
  tabular?: boolean;
}

const isSerif = (variant: TypeStyle) =>
  "fontFamily" in type[variant] &&
  type[variant].fontFamily === fontFamily.serif;

function SerifText({ style, ...props }: TextProps) {
  const serifLine = useSerifLine();
  return <Text style={[style, serifLine]} {...props} />;
}

/** Text in Tide's type and colour; unlike `Text`, it follows Dynamic Type. */
export function TideText({
  variant = "body",
  color = "text",
  tabular,
  style,
  ...props
}: TideTextProps) {
  const Line = isSerif(variant) ? SerifText : Text;
  return (
    <Line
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
