import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import {
  type RequestState,
  type RequestTone,
  requestTone,
} from "./requestStatus";

const LOOK: Record<RequestTone, { fill: string; text: string }> = {
  neutral: { fill: tide.surface2, text: tide.text2 },
  waiting: { fill: withAlpha(tide.waiting, 0.14), text: tide.waiting },
  positive: { fill: withAlpha(tide.positive, 0.15), text: tide.positive },
  danger: { fill: withAlpha(tide.danger, 0.15), text: tide.danger },
};

export const statusColor = (state: RequestState): string =>
  LOOK[requestTone(state)].text;

/** `label` replaces the state's own word (manhwa requests borrow the tones). */
export function StatusPill({
  state,
  label,
}: {
  state: RequestState;
  label?: string;
}) {
  const { t } = useTranslation();
  const look = LOOK[requestTone(state)];
  return (
    <View style={[styles.pill, { backgroundColor: look.fill }]}>
      <TideText
        variant='caption'
        style={[styles.text, { color: look.text }]}
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
      >
        {label ?? t(`adafin.search.status.${state}`)}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: radii.capsule,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  text: { fontWeight: "600" },
});
