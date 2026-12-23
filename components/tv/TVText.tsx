import type { TextStyle } from "react-native";
import { Text } from "@/components/common/Text";
import {
  type ScaledTVTypography,
  useScaledTVTypography,
} from "@/constants/TVTypography";
import { type TideColor, tide } from "@/design/colors";
import { fontFamily, tabularNums } from "@/design/type";

const VARIANTS = {
  /** The one name a screen is about. */
  display: { size: "display", serif: true },
  title: { size: "title", serif: true },
  /** Over a row or a group. */
  heading: { size: "heading", serif: true },
  body: { size: "body" },
  /** On a button, or the name in a list row. */
  label: { size: "body", weight: "600" },
  caption: { size: "callout" },
} as const satisfies Record<
  string,
  {
    size: keyof ScaledTVTypography;
    serif?: boolean;
    weight?: TextStyle["fontWeight"];
  }
>;

export type TVTextVariant = keyof typeof VARIANTS;

type TVTextProps = Parameters<typeof Text>[0] & {
  variant?: TVTextVariant;
  color?: TideColor;
  tabular?: boolean;
};

/** Text in Tide's type and colour, at the sizes of the TV's scale. */
export function TVText({
  variant = "body",
  color = "text",
  tabular,
  style,
  ...props
}: TVTextProps) {
  const typography = useScaledTVTypography();
  const look: {
    size: keyof ScaledTVTypography;
    serif?: boolean;
    weight?: TextStyle["fontWeight"];
  } = VARIANTS[variant];
  return (
    <Text
      style={[
        { fontSize: typography[look.size], color: tide[color] },
        look.serif && { fontFamily: fontFamily.serif, fontWeight: "600" },
        look.weight && { fontWeight: look.weight },
        tabular && tabularNums,
        style,
      ]}
      {...props}
    />
  );
}
