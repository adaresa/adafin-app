import { StyleSheet, View } from "react-native";
import type { MediaKind } from "@/utils/media/cardModel";
import { tide } from "../colors";
import { sizes } from "../space";
import type { TypeStyle } from "../type";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";

export interface KindMarkerProps {
  kind: MediaKind;
  /** The words after the glyph: the kind ("Show") or a position ("S2 · E4"). */
  label: string;
  variant?: Extract<TypeStyle, "caption" | "secondary" | "eyebrow">;
}

/** No colour per medium. */
export function KindMarker({
  kind,
  label,
  variant = "caption",
}: KindMarkerProps) {
  return (
    <View style={styles.row}>
      <TideIcon
        name={kind}
        size={sizes.inlineIcon}
        color={variant === "eyebrow" ? tide.text3 : tide.text2}
        scaleWithText
      />
      <TideText
        variant={variant}
        color={variant === "eyebrow" ? "text3" : "text2"}
        numberOfLines={1}
        tabular
        style={styles.label}
      >
        {label}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 5 },
  label: { flexShrink: 1 },
});
